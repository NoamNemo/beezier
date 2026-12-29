import { useState } from 'react';
import { describe, isHebrew, SIMILAR } from '../../core/charsets';
import { cornerAxis, insertNode, keyOf, parseKey, removeNodes, setNode, setSide, toCorner, toSmooth, toStraight } from '../../core/edit';
import { contoursBounds, flatten, transform } from '../../core/geometry/curve';
import { simplify } from '../../core/geometry/fit';
import { addGuide, guidesOn, heightsOf, rangeOf, REACH, removeGuide, setGuide, SLANT } from '../../core/guides';
import { addStarter, isDrawn } from '../../core/model/project';
import type { Cap, Contour, Guide, Node } from '../../core/model/types';
import { alignToLines } from '../../core/trace/align';
import looks from '../../assets/starters.json';
import { change, go, loadStarter, oops, setGlyph, toast, useApp } from '../../store/app';
import { engine } from '../../store/engine';
import { Button, IconButton, Segmented, Sheet, Slider, Stepper, Switch } from '../common';
import { LookArt } from '../Home';
import { Icon } from '../icons';
import { Sides } from '../TryScreen';
import { finishPen } from './Canvas';
import { clear, clipboard, edit, selectNode, useEdit } from './state';

const CAPS: { value: Cap; label: string }[] = [{ value: 'round', label: 'Round' }, { value: 'flat', label: 'Straight' }, { value: 'butt', label: 'Cut' }];
let n = 0;
const act = () => `act${++n}`;
export const setContours = (char: string, f: (cs: Contour[]) => Contour[], key: string | null = null) => setGlyph(char, (g) => ({ ...g, contours: f(g.contours) }), key);
/** Affine change around the middle of the selected shapes. */
export function reshape(char: string, ids: number[], m: [number, number, number, number]) {
  setContours(char, (cs) => {
    const b = contoursBounds(ids.map((i) => cs[i]).filter(Boolean));
    if (!b) return cs;
    const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
    return cs.map((k, i) => (ids.includes(i) ? transform([k], m[0], m[1], m[2], m[3], x - m[0] * x - m[2] * y, y - m[1] * x - m[3] * y)[0] : k));
  });
}
export function removeSelected(char: string) {
  const { sel, shapes } = useEdit.getState();
  if (sel.length) setContours(char, (cs) => removeNodes(cs, sel)); else if (shapes.length) setContours(char, (cs) => cs.filter((_, i) => !shapes.includes(i)));
  clear();
}
export function paste(char: string) {
  const b = clipboard.get();
  if (!b?.length) return;
  const at = useApp.getState().project!.glyphs[char].contours.length;
  setContours(char, (cs) => [...cs, ...structuredClone(b)]);
  edit({ tool: 'select', sel: [], shapes: b.map((_, i) => at + i), active: null });
}
export function copy(char: string) { const { shapes } = useEdit.getState(), cs = useApp.getState().project!.glyphs[char].contours, c = shapes.length ? shapes.map((i) => cs[i]) : cs; if (c.length) { clipboard.set(c); toast(shapes.length ? 'Shape copied. Open any letter to paste it.' : 'Letter copied. Open any letter to paste it.'); } }

export function Panel({ char, onTrace }: { char: string; onTrace: () => void }) {
  const s = useEdit(), g = useApp((x) => x.project!.glyphs[char]);
  if (s.tool === 'guides') return <GuidePanel char={char} />;
  if (g.components) return <Accent char={char} />;
  const line = s.active !== null ? g.contours[s.active] : undefined;
  if (line && s.sel.length === 1) return <><div className="row nowrap"><p className="hint grow">{line.nodes.length > 1 && line.nodes[line.nodes.length - 1].out ? 'The next side curves on from here. For a sharp turn, choose Corner or tap the point again.' : 'Tap to add points, drag for curves. Tap the first point to close.'}</p><Button kind="main" icon="check" onClick={() => finishPen(char)}>Done</Button></div><PointPanel char={char} sel={s.sel} /></>;
  if (s.sel.length) return <PointPanel char={char} sel={s.sel} />;
  if (s.shapes.some((i) => g.contours[i])) return <ShapePanel char={char} ids={s.shapes.filter((i) => g.contours[i])} />;
  if (s.tool === 'brush' || s.tool === 'line') return <><Slider compact label="Thickness" value={s.width} min={10} max={260} onChange={(width) => edit({ width })} /><Segmented label="Line ends" value={s.cap} onChange={(cap) => edit({ cap })} options={CAPS} />{s.tool === 'brush' ? <><Slider compact label="Steady hand" value={s.steady} min={0} max={100} onChange={(steady) => edit({ steady })} ends={['Follow every move', 'Smooth it out']} /><Switch label="Pen pressure" hint="Press harder for a thicker line, with a stylus" value={s.pressure} onChange={(pressure) => edit({ pressure })} /></> : <p className="hint">Tap to place points, drag for curves. Then pull the red bar to set the thickness at each point.</p>}</>;
  if (s.tool === 'figure') return <><Segmented label="Shape" value={s.figure} onChange={(figure) => edit({ figure })} options={[{ value: 'ellipse', label: 'Circle' }, { value: 'rectangle', label: 'Box' }, { value: 'dot', label: 'Dot' }]} /><p className="hint">Drag to draw it, or tap for a standard size. A shape inside another one becomes a hole.</p></>;
  if (s.tool === 'shape') return <p className="hint">Tap around the edge of a filled shape. Drag for curves. Tap the first point to close it.</p>;
  if (s.tool === 'knife') return <p className="hint">Drag across a line or shape to cut it in two.</p>;
  return <LetterPanel char={char} onTrace={onTrace} />;
}
function PointPanel({ char, sel }: { char: string; sel: string[] }) {
  const cs = useApp((x) => x.project!.glyphs[char].contours), pts = sel.map(parseKey).filter(([c, i]) => cs[c]?.nodes[i]);
  if (!pts.length) return null;
  const [c, i] = pts[0], k = cs[c], q = k.nodes[i], line = pts.every(([a]) => cs[a].stroke), end = !k.closed && (i === 0 || i === k.nodes.length - 1), corner = pts.some(([a, b]) => (cornerAxis(cs[a], b)?.turn ?? 0) > 0.2) || (!!k.stroke && end), ns = pts.map(([a, b]) => cs[a].nodes[b]);
  // The end of a line that is still being drawn: the choice decides how the line goes on.
  const drawing = useEdit((x) => x.active) === c && end && i > 0, bent = (m: Node) => !!(m.in || m.out), kind = ns.every((m) => !bent(m)) ? 'straight' : ns.every((m) => m.smooth) || (end && !drawing) ? 'curve' : ns.every((m) => bent(m) && !m.smooth) ? 'corner' : null;
  const each = (f: (n: Node) => Node, key: string) => setContours(char, (x) => pts.reduce((m, [a, b]) => setNode(m, a, b, f), x), key), id = sel.join();
  return <>
    {!drawing && k.nodes.length > 1 && <h2>{pts.length > 1 ? `${pts.length} points` : end ? 'End of the line' : 'Point'}</h2>}
    {k.nodes.length > 1 && <Segmented tall label="Kind of point" value={kind} onChange={(v) => setContours(char, (x) => pts.reduce((m, [a, b]) => (v === 'curve' ? toSmooth(m, a, b, drawing) : v === 'corner' ? toCorner(m, a, b, drawing) : toStraight(m, a, b)), x))} options={[{ value: 'straight', label: 'Straight', icon: 'straight' }, ...(end && !drawing ? [] : [{ value: 'corner' as const, label: 'Corner', icon: 'cusp' }]), { value: 'curve', label: 'Curve', icon: 'smooth' }]} />}
    {kind === 'corner' && !drawing && pts.length === 1 && <div className="row" role="group" aria-label="Sides of this corner">{([['in', 'Curve before'], ['out', 'Curve after']] as const).map(([w, name]) => <button key={w} type="button" className={`chip ${q[w] ? 'on' : ''}`} aria-pressed={!!q[w]} onClick={() => setContours(char, (x) => setSide(x, c, i, w, !q[w]))}>{name}</button>)}</div>}
    {line && <Slider compact label="Thickness here" value={Math.round(q.w ?? k.stroke!.width)} min={6} max={320} onChange={(w) => each((m) => ({ ...m, w }), `w${id}`)} onReset={pts.some(([a, b]) => cs[a].nodes[b].w !== undefined) ? () => each(({ w: _, ...m }) => m, act()) : undefined} />}
    {corner && <Slider compact label={end ? 'Roundness of this end' : 'Roundness of this corner'} value={Math.round(q.r ?? (end && k.stroke!.cap === 'round' ? (q.w ?? k.stroke!.width) / 2 : 0))} min={0} max={260} onChange={(r) => each((m) => ({ ...m, r }), `r${id}`)} onReset={pts.some(([a, b]) => cs[a].nodes[b].r !== undefined) ? () => each(({ r: _, ...m }) => m, act()) : undefined} />}
    <div className="row">
      {pts.length === 1 && !end && <Button icon="plus" onClick={() => { setContours(char, (x) => x.map((m, a) => (a === c ? insertNode(m, i, 0.5) : m))); selectNode(keyOf(c, i + 1)); }}>Point</Button>}
      <Button kind="danger" icon="trash" onClick={() => removeSelected(char)}>Delete</Button>
    </div>
  </>;
}
/** The guide lines of the font. They are moved here or straight on the drawing area. */
function GuidePanel({ char }: { char: string }) {
  const p = useApp((x) => x.project!), s = useEdit(), hebrew = isHebrew(char), heights = heightsOf(p.metrics, hebrew).filter((h) => h.key), mine = guidesOn(p, char), g = mine.find((x) => x.id === s.guide), h = heights.find((x) => x.key === s.guide), many = (p.guides ?? []).length;
  const done = () => edit({ tool: p.glyphs[char].contours.length || p.glyphs[char].components ? 'select' : 'brush', guide: null });
  const add = (kind: Guide['kind']) => {
    const r = addGuide(useApp.getState().project!, kind, kind === 'level' ? (hebrew ? p.metrics.heb : p.metrics.xh) / 2 : s.view.x, kind === 'level' ? heights.map((x) => x.y) : []);
    change(() => r.p, act()); edit({ guide: r.id, own: true });
  };
  const set = (to: Partial<Omit<Guide, 'id' | 'kind'>>, what: string) => change((x) => setGuide(x, s.guide!, to), `guide${s.guide}${what}`);
  return <>
    <div className="guidehead"><h2>Guides</h2><Button icon="plus" aria-label="Add a level line" onClick={() => add('level')}>Level</Button><Button icon="plus" aria-label="Add an upright line" onClick={() => add('upright')}>Upright</Button><IconButton icon="check" label="Done" className="doneb" onClick={done} /></div>
    <div className="chips" role="group" aria-label="Choose a line">{(s.own ? mine : []).map((x) => <button key={x.id} type="button" className={`chip own ${x.id === s.guide ? 'on' : ''}`} aria-pressed={x.id === s.guide} onClick={() => edit({ guide: x.id })}>{x.name || 'No name'}</button>)}{heights.map((x) => <button key={x.key} type="button" className={`chip ${x.key === s.guide ? 'on' : ''}`} aria-pressed={x.key === s.guide} onClick={() => edit({ guide: x.key! })}>{x.name}</button>)}</div>
    {g && <>
      <Stepper label={g.kind === 'level' ? 'Height' : 'Place'} value={g.at} min={REACH[0]} max={REACH[1]} onChange={(at) => set({ at }, 'at')} />
      {g.kind === 'upright' && <Slider compact label="Slant" value={g.slant ?? 0} min={-SLANT} max={SLANT} onChange={(slant) => set({ slant }, 'slant')} reset={0} format={(v) => `${v}°`} />}
      <div className="row nowrap"><input className="input grow" aria-label="Name of this line" placeholder="Name, such as crossbar" value={g.name} maxLength={60} onChange={(e) => set({ name: e.target.value }, 'name')} /><Button kind="danger" icon="trash" onClick={() => { change((x) => removeGuide(x, g.id), act()); edit({ guide: null }); }}>Delete</Button></div>
      <Segmented label="Show this line on" value={g.only ? 'one' : 'all'} onChange={(v) => set({ only: v === 'one' ? char : undefined }, 'only')} options={[{ value: 'all', label: 'Every letter' }, { value: 'one', label: `Only ${char}` }]} />
    </>}
    {h && <><Stepper label="Height" value={h.y} min={rangeOf(p.metrics, h.key!)[0]} max={rangeOf(p.metrics, h.key!)[1]} onChange={(at) => set({ at }, 'at')} /><p className="hint">This height counts for the whole font. Letters you already have stay as they are: open one and choose <Icon name="lines" size={16} /> Fit to lines to move it.</p></>}
    {!g && !h && <p className="hint">Drag a line to move it. Points snap to your own lines in every letter, so stems, bars and curves end up in the same place.</p>}
    {!!many && <Switch label="Show my lines" value={s.own} onChange={(own) => edit({ own, guide: null })} />}
  </>;
}
function ShapePanel({ char, ids }: { char: string; ids: number[] }) {
  const cs = useApp((x) => x.project!.glyphs[char].contours), ks = ids.map((i) => cs[i]), lines = ks.every((k) => k.stroke), fills = ks.every((k) => !k.stroke), k = ks[0], key = ids.join();
  const each = (f: (k: Contour) => Contour, key: string | null = null) => setContours(char, (x) => x.map((m, i) => (ids.includes(i) ? f(m) : m)), key);
  const melt = async (list: number[]) => { try { const out = await engine.call<Contour[]>('expand', list.map((i) => cs[i])); setContours(char, (x) => [...x.filter((_, i) => !list.includes(i)), ...out]); clear(); } catch (e) { oops(e); } };
  return <>
    <h2>{ids.length > 1 ? `${ids.length} shapes` : lines ? 'Line' : 'Shape'}</h2>
    {lines && <><Slider compact label="Thickness" value={k.stroke!.width} min={10} max={300} onChange={(w) => each((m) => { const f = w / m.stroke!.width; return { ...m, stroke: { ...m.stroke!, width: w }, nodes: m.nodes.map((q) => (q.w === undefined ? q : { ...q, w: Math.round(q.w * f) })) }; }, `width${key}`)} /><Segmented label="Line ends" value={k.stroke!.cap} onChange={(cap) => { edit({ cap }); each((m) => ({ ...m, stroke: { ...m.stroke!, cap } })); }} options={CAPS} /></>}
    {fills && <Segmented label="Fill" value={k.mode ?? 'auto'} onChange={(mode) => each((m) => ({ ...m, mode }))} options={[{ value: 'auto', label: 'Automatic' }, { value: 'solid', label: 'Ink' }, { value: 'hole', label: 'Hole' }]} />}
    <div className="tiles">
      <Button icon="flipH" onClick={() => reshape(char, ids, [-1, 0, 0, 1])}>Mirror</Button><Button icon="flipV" onClick={() => reshape(char, ids, [1, 0, 0, -1])}>Flip</Button><Button icon="turn" onClick={() => reshape(char, ids, [-1, 0, 0, -1])}>Turn</Button>
      <Button icon="copy" onClick={() => copy(char)}>Copy</Button><Button icon="plus" onClick={() => { const at = cs.length; setContours(char, (x) => [...x, ...ids.map((i) => transform([x[i]], 1, 0, 0, 1, 40, -40)[0])]); edit({ shapes: ids.map((_, i) => at + i), sel: [] }); }}>Double</Button>
      {fills && <Button icon="curve" onClick={() => each((m) => simplify(m, 4, (x) => flatten(x)))}>Simplify</Button>}
      {(ids.length > 1 || lines) && <Button icon="shapes" onClick={() => void melt(ids)}>{ids.length > 1 ? 'Merge' : 'To shape'}</Button>}
      <Button kind="danger" icon="trash" onClick={() => removeSelected(char)}>Delete</Button>
    </div>
  </>;
}
function LetterPanel({ char, onTrace }: { char: string; onTrace: () => void }) {
  const p = useApp((x) => x.project!), g = p.glyphs[char], empty = !g.contours.length, [more, setMore] = useState(false), like = (SIMILAR[char] ?? []).filter(([c]) => p.glyphs[c]?.contours.length);
  const start = ([from, flip]: [string, ('h' | 'v' | 'r')?]) => {
    const src = p.glyphs[from], cs = structuredClone(src.contours), b = contoursBounds(cs)!, x = b.x0 + b.x1, y = b.y0 + b.y1, m = !flip ? cs : flip === 'h' ? transform(cs, -1, 0, 0, 1, x, 0) : flip === 'v' ? transform(cs, 1, 0, 0, -1, 0, y) : transform(cs, -1, 0, 0, -1, x, y);
    setGlyph(char, (q) => ({ ...q, contours: alignToLines(m, char, p.metrics), from: src.from }));
  };
  if (empty) return <>
    <h2>{describe(char)} is empty</h2>
    <div className="tiles"><Button icon="brush" onClick={() => edit({ tool: 'brush' })}>Draw</Button><Button icon="photo" onClick={onTrace}>Trace a picture</Button><Button icon="sparkle" onClick={() => setMore(true)}>Ready-made</Button>{clipboard.get() && <Button icon="paste" onClick={() => paste(char)}>Paste</Button>}</div>
    {!!like.length && <div className="row"><span className="soft">Start from</span>{like.map((l) => <Button key={l.join()} onClick={() => start(l)}>{l[0]}{l[1] === 'h' ? ' mirrored' : l[1] === 'v' ? ' upside down' : l[1] === 'r' ? ' turned' : ''}</Button>)}</div>}
    {more && <ReadyOne char={char} onClose={() => setMore(false)} />}
  </>;
  const off = p.style.round;
  return <>
    <h2>{describe(char)}</h2>
    <div className="tiles"><Button icon="lines" onClick={() => { setContours(char, (cs) => alignToLines(cs, char, p.metrics)); }}>Fit to lines</Button><Button icon="photo" onClick={onTrace}>Trace</Button><Button icon="copy" onClick={() => { clear(); copy(char); }}>Copy</Button>{clipboard.get() && <Button icon="paste" onClick={() => paste(char)}>Paste</Button>}<Button icon="sparkle" onClick={() => setMore(true)}>Ready-made</Button><Button kind="danger" icon="trash" onClick={() => { setGlyph(char, (q) => ({ char: q.char, contours: [], image: q.image }), act()); clear(); }}>Clear</Button></div>
    <Slider compact label="Thickness of this letter" value={g.weight ?? 0} min={-60} max={80} onChange={(v) => setGlyph(char, (q) => ({ ...q, weight: v || undefined }), `gw${char}`)} reset={0} format={(v) => (v > 0 ? `+${v}` : String(v))} />
    <Slider compact label="Corner roundness" value={g.round ?? off} min={0} max={80} onChange={(v) => setGlyph(char, (q) => ({ ...q, round: v }), `gr${char}`)} onReset={g.round === undefined ? undefined : () => setGlyph(char, ({ round: _, ...q }) => q)} />
    {g.image && <Slider compact label="Picture behind" value={Math.round(g.image.opacity * 100)} min={0} max={100} onChange={(v) => setGlyph(char, (q) => ({ ...q, image: v ? { ...q.image!, opacity: v / 100 } : undefined }), `im${char}`)} hint="Move to 0 to remove it" />}
    <div className="stack sides"><Sides char={char} inEditor /></div>
    {more && <ReadyOne char={char} onClose={() => setMore(false)} />}
  </>;
}
function ReadyOne({ char, onClose }: { char: string; onClose: () => void }) {
  const sets = useApp((x) => x.project!.sets);
  const pick = async (id: string) => { try { const f = await loadStarter(id); if (!f.glyphs[char]) { toast('That alphabet does not have this character.'); return; } change((p) => addStarter(p, f, [char], useEdit.getState().cap)); clear(); edit({ tool: 'select' }); onClose(); } catch (e) { oops(e); } };
  return <Sheet title={`Ready-made ${char}`} onClose={onClose} wide><div className="looks">{looks.map((l) => <button key={l.id} type="button" className="look" onClick={() => void pick(l.id)}><LookArt l={l} sets={sets} /><b>{l.look}</b><small>From {l.name}</small></button>)}</div></Sheet>;
}
function Accent({ char }: { char: string }) {
  const p = useApp((x) => x.project!), g = p.glyphs[char], ks = g.components!, moved = ks.some((k) => k.dx || k.dy), missing = ks.filter((k) => !isDrawn(p, k.char));
  const free = async () => {
    try {
      const o = engine.get(char);
      if (!o) return;
      const cs = await engine.call<Contour[]>('expand', o.contours.map((c) => ({ ...c, mode: undefined })));
      const from = ks.map((k) => p.glyphs[k.char].from).find(Boolean);
      setGlyph(char, (q) => ({ ...q, components: undefined, contours: cs, from }));
    } catch (e) { oops(e); }
  };
  return <>
    <h2>{describe(char)}</h2>
    <p className="soft">{missing.length ? `Draw ${missing.map((k) => describe(k.char)).join(' and ')} first, and this letter builds itself.` : 'Built from the letter and the accent below. Drag on the letter to move the accent.'}</p>
    <div className="tiles">{ks.map((k) => <Button key={k.char} onClick={() => go('edit', k.char)}>Edit {k.char === char ? 'letter' : k.char}</Button>)}{moved && <Button onClick={() => setGlyph(char, (q) => ({ ...q, components: q.components!.map((k) => ({ ...k, dx: 0, dy: 0 })) }))}>Reset position</Button>}{!missing.length && <Button onClick={() => void free()}>Make independent</Button>}</div>
  </>;
}
