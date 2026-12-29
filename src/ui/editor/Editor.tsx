import { useEffect, useMemo, useRef, useState } from 'react';
import { describe } from '../../core/charsets';
import { moveNodes } from '../../core/edit';
import { transform } from '../../core/geometry/curve';
import { toSvgPath } from '../../core/geometry/outline-path';
import { StarterFile, starterContours } from '../../core/model/starters';
import { removeGuide, setGuide } from '../../core/guides';
import { previewText } from '../../core/text';
import { alignToLines } from '../../core/trace/align';
import { change, go, loadStarter, redo, toast, undo, useApp } from '../../store/app';
import { engine, useText } from '../../store/engine';
import { ActionList, Button, download, IconButton, Segmented, Sheet, Switch } from '../common';
import { Icon, IconName } from '../icons';
import { Canvas, finishPen } from './Canvas';
import { copy, Panel, paste, removeSelected, setContours } from './Panel';
import { clear, edit, PreviewSize, Tool, useEdit } from './state';
import { Trace } from './Trace';

const TOOLS: { id: Tool; label: string; icon: IconName; key: string }[] = [
  { id: 'select', label: 'Edit', icon: 'select', key: 'v' }, { id: 'brush', label: 'Brush', icon: 'brush', key: 'b' }, { id: 'line', label: 'Line', icon: 'line', key: 'l' }, { id: 'shape', label: 'Pen', icon: 'shape', key: 'p' }, { id: 'figure', label: 'Shapes', icon: 'shapes', key: 's' }, { id: 'knife', label: 'Knife', icon: 'knife', key: 'k' }, { id: 'hand', label: 'Move', icon: 'hand', key: 'h' },
];
export function Editor() {
  const char = useApp((s) => s.char), p = useApp((s) => s.project!), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length), s = useEdit(), g = p.glyphs[char], [trace, setTrace] = useState(false), [view, setView] = useState(false), [words, setWords] = useState(false);
  const list = p.order, at = list.indexOf(char), step = (d: number) => { finishPen(char); go('edit', list[(at + d + list.length) % list.length], true); };
  useEffect(() => {
    clear();
    // Guide lines stay open from letter to letter, to compare them.
    if (useEdit.getState().tool === 'guides') { edit({ auto: true }); return; }
    // An empty letter starts with a drawing tool; a finished one with the editing tool.
    const empty = !useApp.getState().project!.glyphs[char].contours.length;
    if (empty && useEdit.getState().tool === 'select') edit({ tool: 'brush' });
    else if (!empty && useEdit.getState().tool !== 'select') edit({ tool: 'select' });
    edit({ auto: true });
  }, [char]);
  useEffect(() => () => { if (useEdit.getState().tool === 'guides') edit({ tool: 'select', guide: null }); }, []);
  // New lines take the thickness that the font already has.
  useEffect(() => { const w = Object.values(p.glyphs).flatMap((x) => x.contours.flatMap((c) => (c.stroke ? [c.stroke.width] : []))).sort((a, b) => a - b); if (w.length) edit({ width: Math.round(w[w.length >> 1]) }); }, [p.id]);
  // Undo can take away a selected point.
  useEffect(() => { const { sel, shapes, active } = useEdit.getState(), cs = g.contours, ok = sel.filter((k) => { const [c, n] = k.split(':').map(Number); return cs[c]?.nodes[n]; }), sh = shapes.filter((i) => cs[i]); if (ok.length !== sel.length || sh.length !== shapes.length || (active !== null && !cs[active])) edit({ sel: ok, shapes: sh, active: active !== null && cs[active] ? active : null }); }, [g.contours]);
  const choose = (tool: Tool) => { finishPen(char); edit({ tool, ...(tool === 'select' ? {} : { sel: [], shapes: [] }), guide: null, solid: false }); };
  const guides = () => choose(useEdit.getState().tool === 'guides' ? (g.contours.length || g.components ? 'select' : 'brush') : 'guides');
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (document.querySelector('dialog[open]') || el.matches?.('input:not([type=range]), textarea, select')) return;
      const { sel, shapes, tool, guide } = useEdit.getState(), cmd = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), arrows: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
      if (cmd) {
        if (k === 'c') copy(char); else if (k === 'x') { copy(char); if (shapes.length) { edit({ sel: [] }); removeSelected(char); } } else if (k === 'v') paste(char);
        else if (k === 'a') { e.preventDefault(); choose('select'); edit({ shapes: useApp.getState().project!.glyphs[char].contours.map((_, i) => i), sel: [] }); }
        else if (k === '0') { e.preventDefault(); edit({ auto: true }); }
        return;
      }
      if (tool === 'guides' && guide && !el.matches?.('input') && (arrows[k] || k === 'delete' || k === 'backspace')) {
        e.preventDefault();
        change((q) => { const own = q.guides?.find((x) => x.id === guide); if (!arrows[k]) return own ? removeGuide(q, guide) : q; const d = arrows[k][own?.kind === 'upright' ? 0 : 1] * (e.shiftKey ? 10 : 1), at = own?.at ?? q.metrics[guide as 'xh']; return setGuide(q, guide, { at: at + d }); }, arrows[k] ? `nudge${guide}` : null);
      } else if (arrows[k] && !el.matches?.('input') && (sel.length || shapes.length)) {
        e.preventDefault();
        const [x, y] = arrows[k], d = e.shiftKey ? 10 : 1;
        setContours(char, (cs) => (sel.length ? moveNodes(cs, sel, { x: x * d, y: y * d }) : cs.map((c, i) => (shapes.includes(i) ? transform([c], 1, 0, 0, 1, x * d, y * d)[0] : c))), 'nudge');
      } else if (k === 'delete' || k === 'backspace') { e.preventDefault(); removeSelected(char); }
      else if (k === 'escape' || k === 'enter') { if (el.matches?.('button') && k === 'enter') return; if (tool === 'guides') { if (guide) edit({ guide: null }); else guides(); } else if (useEdit.getState().active !== null) finishPen(char); else clear(); }
      else if (k === 'pagedown') step(1); else if (k === 'pageup') step(-1); else if (k === 'g' && !e.altKey) guides();
      else { const t = TOOLS.find((x) => x.key === k); if (t && !e.altKey) choose(t.id); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  });
  const ghost = useGhost(char, s.ghost !== null && (!g.contours.length && !g.components || s.tool === 'brush') ? s.ghost : null);
  return (
    <div className="editor">
      <header className="topbar">
        <IconButton icon="back" label="All letters" onClick={() => { finishPen(char); go('letters'); }} />
        <IconButton icon="undo" label="Undo" disabled={!past} onClick={undo} /><IconButton icon="redo" label="Redo" disabled={!future} onClick={redo} />
        <div className="who"><IconButton icon="back" label="Previous letter" onClick={() => step(-1)} /><b title={describe(char)}>{char}</b><IconButton icon="next" label="Next letter" onClick={() => step(1)} /></div>
        <IconButton icon="eye" label="Preview without points" on={s.solid} onClick={() => edit({ solid: !s.solid })} /><IconButton icon="more" label="View options" onClick={() => setView(true)} />
      </header>
      <nav className="tools" aria-label="Tools">{TOOLS.map((t) => <button key={t.id} type="button" className={s.tool === t.id ? 'on' : ''} aria-pressed={s.tool === t.id} title={`${t.label} (${t.key.toUpperCase()})`} onClick={() => choose(t.id)}><Icon name={t.icon} />{t.label}</button>)}</nav>
      <div className="stage">{s.preview !== 'off' && s.tool !== 'guides' && <div className={`context ${s.preview}`}><Words char={char} /></div>}<Canvas char={char} ghost={ghost} /><div className="corner">{!s.auto && <button type="button" className="fitbtn" onClick={() => edit({ auto: true })}><Icon name="fit" size={18} />Fit</button>}<IconButton icon="guides" label="Guide lines" on={s.tool === 'guides'} title="Guide lines (G)" onClick={guides} /></div>{s.preview !== 'off' && s.tool !== 'guides' && <IconButton icon="text" label="Change the preview" className="wordsb" onClick={() => setWords(true)} />}</div>
      <aside className="panel" aria-label="Options"><Panel char={char} onTrace={() => setTrace(true)} /></aside>
      {trace && <Trace char={char} onClose={() => setTrace(false)} />}
      {words && <PreviewSheet char={char} onClose={() => setWords(false)} />}
      {view && <Sheet title="View" onClose={() => setView(false)}>
        <Switch label="Snap to guide lines" hint="Points jump to the lines and level with each other" value={s.snap} onChange={(snap) => edit({ snap })} />
        <div className="field"><span>Faint letter to follow</span><Segmented label="Faint letter to follow" value={s.ghost ?? 'none'} onChange={(v) => edit({ ghost: v === 'none' ? null : v })} options={[{ value: 'line', label: 'Lines' }, { value: 'heebo', label: 'Clean' }, { value: 'frank', label: 'Classic' }, { value: 'none', label: 'None' }]} /></div>
        <ActionList onDone={() => setView(false)} items={[{ label: 'Fit letter to the screen', icon: 'fit', run: () => edit({ auto: true }) }, { label: 'Guide lines', icon: 'guides', hint: 'Move the heights and add lines of your own', run: () => choose('guides') }, { label: 'Preview in the corner', icon: 'text', hint: 'Choose the words and the size', run: () => setWords(true) }, { label: 'Write text with this font', icon: 'letters', run: () => go('try') }, { label: 'Save this letter as SVG', icon: 'finish', hint: 'For Illustrator, Inkscape, Figma or a website', run: () => saveSvg(char) }]} />
        <p className="hint">Two fingers zoom and move the page. With a mouse: scroll to zoom, hold Space to move. Shift keeps things straight. Hold Alt while you pull a curve to break it at the point.</p>
      </Sheet>}
    </div>
  );
}
function saveSvg(char: string) {
  const o = engine.get(char), p = useApp.getState().project!;
  if (!o?.bounds) return toast('This letter is still empty.');
  const b = o.bounds, w = b.x1 - b.x0, h = b.y1 - b.y0, r = (n: number) => Math.round(n * 10) / 10;
  download(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(b.x0)} ${r(-b.y1)} ${r(w)} ${r(h)}" width="${r(w)}" height="${r(h)}"><path d="${o.d}"/></svg>`, `${p.meta.family} ${/[A-Za-z0-9]/.test(char) ? char : `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`}.svg`, 'image/svg+xml');
}
/** The letter in the user's own words or among its neighbours, always in the final look. */
function Words({ char }: { char: string }) {
  const glyphs = useApp((s) => s.project!.glyphs), own = useApp((s) => s.project!.preview), text = useMemo(() => previewText(char, own, (c) => !!glyphs[c]?.contours.length), [char, glyphs, own]);
  const r = useText(text, 1e6), l = r?.lines[0];
  if (!r || !l || !l.width) return null;
  // Letters that are not drawn yet are pale and in the lettering of the app.
  return <svg className="words" data-text={text} viewBox={`0 ${-r.asc - 200} ${l.width} ${r.asc - r.desc + 260}`} preserveAspectRatio="xMaxYMax" role="img" aria-label={`Preview: ${text}`}>{l.glyphs.map((g) => (r.paths[g.char] ? <path key={g.i} d={r.paths[g.char]} transform={`translate(${g.x} 0)`} /> : <text key={g.i} x={g.x + g.adv / 2} textAnchor="middle" fontSize={960}>{g.char}</text>))}</svg>;
}
const SIZES: { value: PreviewSize; label: string }[] = [{ value: 'off', label: 'Off' }, { value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }];
function PreviewSheet({ char, onClose }: { char: string; onClose: () => void }) {
  const own = useApp((s) => s.project!.preview) ?? '', size = useEdit((s) => s.preview), box = useRef<HTMLTextAreaElement>(null), shown = own.split('\n').some((l) => [...l].includes(char));
  useEffect(() => { box.current?.focus(); }, []);
  const set = (text: string) => change((p) => { const { preview: _, ...q } = p, t = text.normalize('NFC'); return t ? { ...q, preview: t } : q; }, 'preview');
  return <Sheet title="Preview in the corner" onClose={onClose} footer={<Button kind="main" onClick={onClose}>Done</Button>}>
    <div className="wordbox"><Words char={char} /></div>
    <label className="field"><span>Your words</span><textarea ref={box} className="input" rows={3} dir="auto" placeholder="For example: Beezier" value={own} maxLength={2000} onChange={(e) => { set(e.target.value); if (size === 'off') edit({ preview: 'small' }); }} /></label>
    <p className="hint">{own.trim() && !shown ? `Your words have no ${char}, so its preview is automatic. Add another line with a word that has it.` : 'Write one or more lines. Each letter shows the first line that it is in. A letter that is in none of them gets an automatic preview.'}</p>
    <div className="field"><span>Size</span><Segmented label="Size of the preview" value={size} onChange={(preview) => edit({ preview })} options={SIZES} /></div>
  </Sheet>;
}
/** A pale open source letter behind an empty one, on this font's own guide lines. */
function useGhost(char: string, id: string | null) {
  const [f, setF] = useState<StarterFile | null>(null), m = useApp((s) => s.project!.metrics);
  useEffect(() => { let on = true; if (!id) setF(null); else loadStarter(id).then((x) => on && setF(x), () => {}); return () => { on = false; }; }, [id]);
  return useMemo(() => {
    if (!f?.glyphs[char]) return null;
    const k = m.cap / f.metrics.cap, cs = alignToLines(transform(starterContours(f, char), k, 0, 0, k, 0, 0), char, m);
    return { d: toSvgPath(cs), line: !!f.line, w: cs[0]?.stroke?.width ?? 0 };
  }, [f, char, m]);
}
