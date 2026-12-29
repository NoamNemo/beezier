import { useEffect, useMemo, useRef, useState } from 'react';
import { charsOf, describe, detailOf, isHebrew, SetId, setsIn } from '../core/charsets';
import { toSvgPath } from '../core/geometry/outline-path';
import { isDrawn, withSets } from '../core/model/project';
import type { Contour, Metrics, Pt } from '../core/model/types';
import { CUSTOM_BASE, customPages, MAX_PAGES, OLD_PAGES, pageChars, pagesFor, Paper as PaperSize, setOfPage, SETS } from '../core/template/layout';
import { placeLetters } from '../core/template/place';
import { alignToLines } from '../core/trace/align';
import { change, go, loadStarter, oops, toast, undo, useApp } from '../store/app';
import { engine, imageWorker } from '../store/engine';
import type { Cell, OpenPage } from '../workers/image';
import { AlphabetSheet, titles } from './Alphabets';
import { Button, download, FileButton, Segmented, Sheet, Slider, Switch } from './common';
import { Icon } from './icons';
import { pagesOf, pixels, readImage } from './image';

interface Shot extends OpenPage { url: string; w: number; h: number; cells: Cell[]; skip: string[]; ink: Record<string, number>; failed?: string }
interface Look { level: number; smooth: number; neat: number }

export function Paper() {
  return <div className="steps"><Print /><section className="card step"><header><h2>Write</h2></header><p className="soft">Use a dark pen, about as thick as you want your letters. Stand each letter on the solid line. Leave a box empty if you don’t need it, and don’t worry about small wobbles.</p></section><Read /><Plain /></div>;
}

/* ---------- 1. print ---------- */
const pagesText = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`;
function Print() {
  const p = useApp((s) => s.project!), [paper, setPaper] = useState<PaperSize>(/-(US|CA|MX|CO|CL|PH)/.test(navigator.language) ? 'letter' : 'a4'), [ghost, setGhost] = useState('none'), [busy, setBusy] = useState(''), [more, setMore] = useState(false);
  const own = useMemo(() => { const known = new Set(charsOf(p.sets)); return p.order.filter((c) => !known.has(c) && !p.glyphs[c].components); }, [p.order, p.sets, p.glyphs]), empty = useMemo(() => p.order.filter((c) => !isDrawn(p, c) && !p.glyphs[c].components), [p.order, p.glyphs]);
  const total = useMemo(() => p.order.filter((c) => !p.glyphs[c].components).length, [p.order, p.glyphs]);
  const print = async (title: string, fixed: number[], chars: string[] = []) => {
    setBusy(title);
    try {
      const pages = [...fixed];
      let custom = p.customPages;
      // The page number is printed on the sheet, so earlier pages of your own characters keep theirs.
      for (const list of customPages(chars)) {
        let i = custom.findIndex((c) => c.join('') === list.join(''));
        if (i < 0) { if (CUSTOM_BASE + custom.length >= MAX_PAGES) throw new Error('This font has used all its extra template pages. Print the pages of a whole alphabet instead.'); i = custom.length; custom = [...custom, list]; }
        pages.push(CUSTOM_BASE + i);
      }
      if (custom !== p.customPages) change((q) => ({ ...q, customPages: custom }));
      const { data } = await engine.call<{ data: Uint8Array<ArrayBuffer> }>('pdf', { pages, custom, paper, title, labels: await loadStarter('heebo'), ghost: ghost === 'none' ? null : await loadStarter(ghost) });
      download(data, `${p.meta.family} template ${title}.pdf`, 'application/pdf');
      toast('Template saved. Print it at 100%, or “actual size”.');
    } catch (e) { oops(e); }
    setBusy('');
  };
  const row = (title: string, hint: string, n: number, run: () => Promise<void>) => <div key={title}><span><b>{title}</b><small>{hint}</small></span><Button icon="paper" disabled={!!busy} aria-label={`Save ${pagesText(n)}: ${title}`} onClick={() => void run()}>{busy === title ? 'Making the pages…' : `Save ${pagesText(n)}`}</Button></div>;
  return (
    <section className="card step">
      <header><h2>Print the template</h2></header>
      <div className="field"><span>Faint letters to write over</span><Segmented label="Faint letters to write over" value={ghost} onChange={setGhost} options={[{ value: 'none', label: 'None' }, { value: 'heebo', label: 'Clean' }, { value: 'frank', label: 'Classic' }, { value: 'amatic', label: 'Tall' }]} /></div>
      <div className="field"><span>Paper size</span><Segmented label="Paper size" value={paper} onChange={setPaper} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }]} /></div>
      <div className="prints">
        {SETS.filter((s) => p.sets.includes(s.id)).map((s) => { const pages = pagesFor(s, p.sets), short = pages.length < s.pages.length + s.shared.length; return row(s.title, short ? 'Letters only. Numbers and punctuation are on the English pages.' : s.id === 'european' ? 'Accent marks and special letters. é, ñ, ü and the rest are built from them.' : detailOf(s.id), pages.length, () => print(s.title, pages)); })}
        {!!own.length && row('Your own characters', `${own.slice(0, 12).join(' ')}${own.length > 12 ? ' …' : ''}`, customPages(own).length, () => print('Your own characters', [], own))}
        {!!empty.length && empty.length < Math.min(total, 80) && row('Only what is still empty', `${empty.slice(0, 14).join(' ')}${empty.length > 14 ? ' …' : ''}`, customPages(empty).length, () => print('Only what is still empty', [], empty))}
      </div>
      {p.sets.length < SETS.length && <div className="row"><Button kind="quiet" icon="plus" onClick={() => setMore(true)}>Add another alphabet</Button></div>}
      <p className="hint">No printer? Open the PDF on a tablet and write on it with a stylus, then save it as a picture.</p>
      {more && <AlphabetSheet onClose={() => setMore(false)} />}
    </section>
  );
}

/* ---------- 3. read ---------- */
function Read() {
  const [shots, setShots] = useState<Shot[]>([]), [busy, setBusy] = useState<{ text: string; f: number } | null>(null), [look, setLook] = useState<Look>({ level: 0, smooth: 35, neat: 70 }), [open, setOpen] = useState<{ s: number; c: number } | null>(null), [mark, setMark] = useState<number | null>(null);
  const p = useApp((s) => s.project!), m = p.metrics, latest = useRef(shots), turn = useRef(0);
  latest.current = shots;
  useEffect(() => () => { void imageWorker().call('closePages'); }, []);
  const opts = (l: Look, extra = 0) => ({ level: Math.max(-1, Math.min(1, (l.level + extra) / 100)), smooth: l.smooth / 100 });
  const read = (key: number, l: Look, tell: (f: number) => void) => imageWorker(tell).call<Cell[]>('readPage', [key, useApp.getState().project!.customPages, opts(l)]);
  const add = async (files: File[]) => {
    try {
      const pages = (await Promise.all(files.map(pagesOf))).flat();
      for (const [i, blob] of pages.entries()) {
        const text = pages.length > 1 ? `Reading page ${i + 1} of ${pages.length}` : 'Reading your page';
        setBusy({ text, f: 0 });
        const c = await readImage(blob), im = pixels(c, undefined, 3300), url = c.toDataURL('image/jpeg', 0.7), o = await imageWorker().call<OpenPage>('openPage', [im], [im.data.buffer as ArrayBuffer]);
        const shot: Shot = { ...o, url, w: c.width, h: c.height, cells: [], skip: [], ink: {} };
        if (o.ready) try { shot.cells = await read(o.key, look, (f) => setBusy({ text, f })); } catch (e) { shot.failed = (e as Error).message; }
        setShots((s) => [...s, shot]);
      }
    } catch (e) { oops(e); }
    setBusy(null);
  };
  /** Reads every page again after a change of the ink or smoothness slider. */
  const reread = (l: Look) => {
    setLook(l);
    if (l.level === look.level && l.smooth === look.smooth) return;
    const mine = ++turn.current;
    setTimeout(async () => {
      if (mine !== turn.current) return;
      try { for (const s of latest.current) { if (!s.cells.length) continue; const cells = await read(s.key, l, () => {}); if (mine !== turn.current) return; setShots((x) => x.map((q) => (q.key === s.key ? { ...q, cells, ink: {} } : q))); } } catch (e) { oops(e); }
    }, 220);
  };
  const place = async (i: number, page: number, corners: Pt[]) => {
    const s = shots[i];
    setMark(null); setBusy({ text: 'Reading your page', f: 0 });
    try { const o = await imageWorker().call<OpenPage>('setCorners', [s.key, page, corners]), cells = await read(s.key, look, (f) => setBusy({ text: 'Reading your page', f })); setShots((x) => x.map((q, j) => (j === i ? { ...q, ...o, cells, failed: undefined } : q))); } catch (e) { oops(e); }
    setBusy(null);
  };
  const neat = (c: Cell) => alignToLines(c.contours, c.char, m, look.neat / 100);
  const wanted = new Map(shots.flatMap((s) => s.cells.filter((c) => !c.empty && c.contours.length && !s.skip.includes(c.char)).map((c) => [c.char, c] as const)));
  const over = [...wanted.keys()].filter((c) => p.glyphs[c]?.contours.length && !p.glyphs[c].from).length;
  const use = () => { take([...wanted.values()].map((c) => ({ char: c.char, contours: neat(c) })), shots.flatMap((s) => (s.page !== null && s.cells.some((c) => wanted.get(c.char) === c) ? setOfPage(s.page)?.id ?? [] : []))); setShots([]); };
  return (
    <section className="card step">
      <header><h2>Read your pages</h2></header>
      <p className="soft">Take a photo of each page, or choose scans. All four corner squares should be in the picture. Everything is read on this device.</p>
      <div className="row"><FileButton kind={shots.length ? 'plain' : 'main'} icon="photo" accept="image/*" capture="environment" onFiles={(f) => void add(f)}>Take photo</FileButton><FileButton icon="open" accept="image/*,application/pdf" multiple onFiles={(f) => void add(f)}>Choose files</FileButton></div>
      {busy && <div className="busy" role="status"><b>{busy.text}</b><div className="meter"><i style={{ width: `${Math.max(4, busy.f * 100)}%` }} /></div></div>}
      {shots.map((s, i) => {
        const got = s.cells.filter((c) => !c.empty && c.contours.length), edge = got.filter((c) => c.touchesEdge);
        return (
          <article key={s.key} className="stack shot">
            <div className="row"><b className="grow">{s.page !== null && s.cells.length ? pageName(s.page, p.customPages) : `Photo ${i + 1}`}</b><Button kind="quiet" onClick={() => setShots((x) => x.filter((q) => q !== s))}>Remove</Button></div>
            {s.failed && <p className="warn">{s.failed}</p>}
            {!s.ready && <div className="warn"><p>The corner squares were not found{s.markers ? ` (only ${s.markers} of 4)` : ''}. Take the photo again with the whole page in view, or show where the corners are.</p><Button onClick={() => setMark(i)}>Mark the corners</Button></div>}
            {s.ready && s.pxPerMm > 0 && s.pxPerMm < 6 && <p className="warn">This picture is small, so curves may look rough. Go closer, or scan at 300 dpi.</p>}
            {!!s.cells.length && !got.length && <p className="warn">No ink was found on this page.</p>}
            {!!edge.length && <p className="hint">{edge.map((c) => c.char).join(' ')} {edge.length === 1 ? 'touches' : 'touch'} the edge of the box. Check {edge.length === 1 ? 'it' : 'them'}.</p>}
            {!!got.length && <div className="found">{s.cells.map((c, j) => (c.empty || !c.contours.length ? null : <Pick key={c.char} char={c.char} contours={neat(c)} m={m} on={!s.skip.includes(c.char)} flag={c.touchesEdge} onClick={() => setOpen({ s: i, c: j })} />))}</div>}
          </article>);
      })}
      {!!wanted.size && <>
        <div className="stack"><Slider label="Ink" value={look.level} min={-60} max={60} onChange={(level) => reread({ ...look, level })} reset={0} format={(v) => (v > 0 ? `+${v}` : String(v))} ends={['Thinner', 'Darker']} />
          <Slider label="Smoothness" value={look.smooth} min={0} max={100} onChange={(smooth) => reread({ ...look, smooth })} reset={35} ends={['Every detail', 'Smooth']} />
          <Slider label="Tidiness" value={look.neat} min={0} max={100} onChange={(v) => reread({ ...look, neat: v })} reset={70} ends={['As written', 'Exactly on the lines']} hint="Evens out heights, so words look calm." /></div>
        <div className="row"><Button kind="main" icon="check" onClick={use}>Add {wanted.size} {wanted.size === 1 ? 'letter' : 'letters'} to my font</Button>{!!over && <p className="hint grow">{over} will replace {over === 1 ? 'a letter' : 'letters'} you made earlier.</p>}</div>
      </>}
      {open && shots[open.s] && <One shot={shots[open.s]} i={open.c} m={m} neat={neat} onClose={() => setOpen(null)}
        onSkip={(skip) => setShots((x) => x.map((q, j) => (j === open.s ? { ...q, skip } : q)))}
        onInk={async (v) => { const s = shots[open.s], c = s.cells[open.c]; setShots((x) => x.map((q, j) => (j === open.s ? { ...q, ink: { ...q.ink, [c.char]: v } } : q))); try { const n = await imageWorker().call<Cell>('readCell', [s.key, open.c, c.char, opts(look, v)]); setShots((x) => x.map((q) => (q.key === s.key && (q.ink[c.char] ?? 0) === v ? { ...q, cells: q.cells.map((k, j) => (j === open.c ? n : k)) } : q))); } catch (e) { oops(e); } }} />}
      {mark !== null && shots[mark] && <Corners shot={shots[mark]} onClose={() => setMark(null)} onDone={(page, c) => void place(mark, page, c)} />}
    </section>
  );
}
/** Puts read letters into the font. They are the user's own from here on. An alphabet that the font did not have yet joins it. */
function take(list: { char: string; contours: Contour[] }[], from: SetId[]) {
  const mine = useApp.getState().project!.sets, fresh = from.filter((s, i) => !mine.includes(s) && from.indexOf(s) === i);
  change((p) => {
    const q = fresh.length ? withSets(p, [...p.sets, ...fresh]) : p, glyphs = { ...q.glyphs }, order = [...q.order];
    for (const { char, contours } of list) { if (!glyphs[char]) order.push(char); glyphs[char] = { char, contours, image: glyphs[char]?.image }; }
    return { ...q, glyphs, order };
  });
  toast(`${list.length} ${list.length === 1 ? 'letter' : 'letters'} added.${fresh.length ? ` Your font now has ${titles(useApp.getState().project!.sets)}.` : ''}`, { action: { label: 'Undo', run: undo } });
  go('letters');
}
const span = (c: string[]) => (c.length > 1 ? `${c[0]} to ${c[c.length - 1]}` : c[0] ?? '');
function pageName(n: number, custom: string[][]) {
  const s = setOfPage(n), all = s ? [...s.pages, ...s.shared] : OLD_PAGES, at = all.indexOf(n), page = all.length > 1 ? `, page ${at + 1}` : '';
  return at < 0 ? `Your own characters: ${span(pageChars(n, custom) ?? [])}` : s ? `${s.title}${page}` : `Older accents and symbols${page}`;
}

function Pick({ char, contours, m, on, flag, onClick }: { char: string; contours: Contour[]; m: Metrics; on: boolean; flag?: boolean; onClick: () => void }) {
  return <button type="button" className={`pick ${on ? '' : 'off'}`} onClick={onClick} aria-label={`${describe(char)}, ${on ? 'will be added' : 'left out'}`}><i>{char}</i>{(on || flag) && <span className="mark"><Icon name={flag ? 'info' : 'check'} size={15} /></span>}<Shape contours={contours} m={m} /></button>;
}
function Shape({ contours, m }: { contours: Contour[]; m: Metrics }) {
  const d = useMemo(() => toSvgPath(contours), [contours]), xs = contours.flatMap((c) => c.nodes.map((n) => n.x)), mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0, top = m.asc + 200, h = top - m.desc + 90;
  return <svg viewBox={`${mid - h * 0.45} ${-top} ${h * 0.9} ${h}`} aria-hidden="true"><path d={d} fillRule="evenodd" /></svg>;
}
function One({ shot, i, m, neat, onClose, onSkip, onInk }: { shot: Shot; i: number; m: Metrics; neat: (c: Cell) => Contour[]; onClose: () => void; onSkip: (s: string[]) => void; onInk: (v: number) => void }) {
  const c = shot.cells[i];
  return <Sheet title={describe(c.char)} onClose={onClose} footer={<Button kind="main" onClick={onClose}>Done</Button>}>
    <div className="traced"><Shape contours={neat(c)} m={m} /></div>
    <Slider label="Ink of this letter" value={shot.ink[c.char] ?? 0} min={-50} max={50} onChange={onInk} reset={0} format={(v) => (v > 0 ? `+${v}` : String(v))} ends={['Thinner', 'Darker']} />
    <Switch label="Add this letter" value={!shot.skip.includes(c.char)} onChange={(on) => onSkip(on ? shot.skip.filter((x) => x !== c.char) : [...shot.skip, c.char])} />
  </Sheet>;
}
function Corners({ shot, onClose, onDone }: { shot: Shot; onClose: () => void; onDone: (page: number, c: Pt[]) => void }) {
  const custom = useApp((s) => s.project!.customPages), sets = useApp((s) => s.project!.sets), { w, h } = shot, [c, setC] = useState<Pt[]>([[0.1, 0.08], [0.9, 0.08], [0.9, 0.92], [0.1, 0.92]].map(([x, y]) => ({ x: x * w, y: y * h }))), mine = (s: (typeof SETS)[number]) => sets.includes(s.id), all = (s: (typeof SETS)[number]) => [...s.pages, ...s.shared], pages = [...SETS.filter(mine).flatMap(all), ...custom.map((_, i) => CUSTOM_BASE + i), ...SETS.filter((s) => !mine(s)).flatMap(all), ...OLD_PAGES], [page, setPage] = useState(shot.page ?? pages[0]), box = useRef<SVGSVGElement>(null), held = useRef<{ i: number; dx: number; dy: number } | null>(null), [live, setLive] = useState<number | null>(null), r = w / 34;
  const at = (e: React.PointerEvent) => { const b = box.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(w, ((e.clientX - b.left) / b.width) * w)), y: Math.max(0, Math.min(h, ((e.clientY - b.top) / b.height) * h)) }; };
  const drop = () => { held.current = null; setLive(null); }, zoom = 900, near = live !== null ? c[live] : null;
  return <Sheet title="Mark the corners" wide onClose={onClose} footer={<Button kind="main" onClick={() => onDone(page, c)}>Read this page</Button>}>
    <p className="soft">Drag each dot to the outer corner of a black square. You can drag from beside the dot, so your finger does not cover it. Start with the dot at the top left of the page as you wrote on it.</p>
    <label className="field"><span>Which page is it?</span><select className="input" value={page} onChange={(e) => setPage(+e.target.value)}>{pages.map((n) => <option key={n} value={n}>{pageName(n, custom)}{n < CUSTOM_BASE ? `: ${span(pageChars(n, custom) ?? [])}` : ''}</option>)}</select></label>
    <div className="cornerbox" style={{ aspectRatio: `${w}/${h}`, maxWidth: `calc(52dvh * ${w / h})` }}><img src={shot.url} alt="Your page" draggable={false} />
      <svg ref={box} viewBox={`0 0 ${w} ${h}`} onPointerDown={(e) => { const p = at(e); let b = 0; c.forEach((q, i) => { if (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(c[b].x - p.x, c[b].y - p.y)) b = i; }); held.current = { i: b, dx: c[b].x - p.x, dy: c[b].y - p.y }; setLive(b); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { const k = held.current; if (k) { const p = at(e); setC((x) => x.map((q, j) => (j === k.i ? { x: Math.max(0, Math.min(w, p.x + k.dx)), y: Math.max(0, Math.min(h, p.y + k.dy)) } : q))); } }} onPointerUp={drop} onPointerCancel={drop}>
        <path d={`M${c.map((q) => `${q.x} ${q.y}`).join('L')}Z`} strokeWidth={r / 5} />{c.map((q, i) => <g key={i}><circle cx={q.x} cy={q.y} r={r} strokeWidth={r / 5} /><circle className="dot" cx={q.x} cy={q.y} r={r / 6} /></g>)}</svg>
      {near && <div className={`cornerzoom ${near.x < w / 2 ? 'right' : ''}`} style={{ backgroundImage: `url(${shot.url})`, backgroundSize: `${zoom}px ${(zoom * h) / w}px`, backgroundPosition: `${60 - (near.x / w) * zoom}px ${60 - (near.y / w) * zoom}px` }} />}</div>
  </Sheet>;
}

/* ---------- letters on plain paper ---------- */
function Plain() {
  const [open, setOpen] = useState(false);
  return <section className="card"><h2>Already have letters on paper?</h2><p className="soft">A sketchbook page, a sign or an old poster works too. Take a photo and type which letters are on it.</p><div className="row"><Button icon="photo" onClick={() => setOpen(true)}>Read letters without the template</Button></div>{open && <PlainSheet onClose={() => setOpen(false)} />}</section>;
}
interface Loose { contours: Contour[]; row: number; x0: number; y0: number; x1: number; y1: number }
function PlainSheet({ onClose }: { onClose: () => void }) {
  const [im, setIm] = useState<HTMLCanvasElement | null>(null), [text, setText] = useState(''), [level, setLevel] = useState(0), [neat, setNeat] = useState(70), [found, setFound] = useState<Loose[] | null>(null), [gone, setGone] = useState<string[]>([]), [busy, setBusy] = useState(false), m = useApp((s) => s.project!.metrics), turn = useRef(0);
  const chars = useMemo(() => [...text.normalize('NFC')].filter((c) => c.codePointAt(0)! > 32 && !/\s/.test(c)), [text]), rtl = chars.length > 0 && chars.filter(isHebrew).length > chars.length / 2;
  useEffect(() => {
    if (!im) return;
    const mine = ++turn.current;
    setBusy(true);
    const t = setTimeout(async () => { try { const r = await imageWorker().call<Loose[]>('letters', [pixels(im, undefined, 2400), { level: level / 100, smooth: 0.35 }, rtl]); if (mine === turn.current) { setFound(r); setGone([]); } } catch (e) { oops(e); } if (mine === turn.current) setBusy(false); }, 150);
    return () => clearTimeout(t);
  }, [im, level, rtl]);
  const id = (l: Loose) => `${l.x0},${l.y0}`, left = found?.filter((l) => !gone.includes(id(l))) ?? [], placed = useMemo(() => placeLetters(left, chars, m).map((l) => ({ ...l, contours: alignToLines(l.contours, l.char, m, neat / 100) })), [found, gone, chars, m, neat]);
  const off = chars.length - left.length;
  return <Sheet title="Letters on plain paper" wide onClose={onClose} footer={found ? <Button kind="main" disabled={!placed.length || busy} onClick={() => { onClose(); take([...new Map(placed.map((l) => [l.char, l])).values()], setsIn(placed.map((l) => l.char))); }}>Add {new Set(placed.map((l) => l.char)).size} letters</Button> : undefined}>
    {!im ? <><p className="soft">Letters should be dark, on plain light paper, and not touch each other.</p><div className="row"><FileButton kind="main" icon="photo" accept="image/*" capture="environment" onFiles={([f]) => void readImage(f, 2600).then(setIm, oops)}>Take photo</FileButton><FileButton icon="open" accept="image/*" onFiles={([f]) => void readImage(f, 2600).then(setIm, oops)}>Choose picture</FileButton></div></> : <>
      <label className="field"><span>Type the letters in the order they appear</span><textarea className="input" rows={2} dir="auto" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="ABCDEF…" /></label>
      {busy ? <p className="soft">Looking for letters…</p> : found && <p className={off && chars.length ? 'warn' : 'soft'} role="status">{!found.length ? 'No letters found. Try “Darker”.' : !chars.length ? `Found ${left.length} letters.` : !off ? `All ${left.length} letters matched.` : off > 0 ? `You typed ${off} more than the ${left.length} letters found. Two letters may be touching.` : `There are ${-off} more shapes than letters you typed. Tap any that are not letters.`}</p>}
      {!!left.length && <div className="found">{left.map((l, i) => { const q = placed[i]; return <button key={id(l)} type="button" className={`pick ${chars[i] ? '' : 'off'}`} aria-label={`Leave out shape ${i + 1}${chars[i] ? `, now ${chars[i]}` : ''}`} onClick={() => setGone((g) => [...g, id(l)])}><i>{chars[i] ?? '?'}</i>{q && chars[i] ? <Shape contours={q.contours} m={m} /> : <Raw l={l} />}</button>; })}</div>}
      {!!gone.length && <Button kind="quiet" onClick={() => setGone([])}>Bring back {gone.length} left out</Button>}
      <Slider label="Ink" value={level} min={-60} max={60} onChange={setLevel} reset={0} format={(v) => (v > 0 ? `+${v}` : String(v))} ends={['Thinner', 'Darker']} /><Slider label="Tidiness" value={neat} min={0} max={100} onChange={setNeat} reset={70} ends={['As written', 'Exactly on the lines']} />
    </>}
  </Sheet>;
}
function Raw({ l }: { l: Loose }) { const xs = l.contours.flatMap((c) => c.nodes.map((n) => n.x)), ys = l.contours.flatMap((c) => c.nodes.map((n) => -n.y)); if (!xs.length) return null; const x = Math.min(...xs), y = Math.min(...ys); return <svg viewBox={`${x - 80} ${y - 160} ${Math.max(...xs) - x + 160} ${Math.max(...ys) - y + 240}`} aria-hidden="true"><path d={toSvgPath(l.contours)} fillRule="evenodd" /></svg>; }
