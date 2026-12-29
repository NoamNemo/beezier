import type { ReactNode } from 'react';
import { cornerAxis, keyOf, lineDirection, parseKey } from '../../core/edit';
import { contoursBounds } from '../../core/geometry/curve';
import { toSvgPath } from '../../core/geometry/outline-path';
import { guideX, heightsOf, Hit } from '../../core/guides';
import type { Contour, Glyph, Guide, Metrics, Pt } from '../../core/model/types';
import type { Out } from '../../workers/engine';
import type { EditState, View } from './state';

/** Distance in pixels between the ink and a thickness grip, and to the roundness handle. */
export const GRIP = 15, ROUND = 27, BOX = 16;
export interface Frame { v: View; w: number; h: number }
export const toScreen = (f: Frame, p: Pt): Pt => ({ x: (p.x - f.v.x) * f.v.k + f.w / 2, y: f.h / 2 - (p.y - f.v.y) * f.v.k });
export const toFont = (f: Frame, p: Pt): Pt => ({ x: (p.x - f.w / 2) / f.v.k + f.v.x, y: (f.h / 2 - p.y) / f.v.k + f.v.y });

/** Places, in pixels, of the grips that belong to a selected point. */
export function gripsOf(f: Frame, k: Contour, n: number) {
  const q = k.nodes[n], c = toScreen(f, q), out: { bar?: [Pt, Pt, Pt, Pt]; dir?: Pt; round?: Pt; axis?: Pt; base?: number } = {};
  let half = 0;
  if (k.stroke) {
    const t = k.nodes.length > 1 ? lineDirection(k, n) : { x: 0, y: 1 }, d = { x: -t.y, y: -t.x }, r = ((q.w ?? k.stroke.width) / 2) * f.v.k, g = r + GRIP;
    half = r; out.dir = d;
    out.bar = [{ x: c.x + d.x * g, y: c.y + d.y * g }, { x: c.x - d.x * g, y: c.y - d.y * g }, { x: c.x + d.x * r, y: c.y + d.y * r }, { x: c.x - d.x * r, y: c.y - d.y * r }];
  }
  const a = cornerAxis(k, n);
  if (a && a.turn > 0.2) {
    const axis = { x: a.dir.x, y: -a.dir.y }, base = k.stroke ? half + GRIP + ROUND : ROUND, d = base + (q.r ?? 0) * f.v.k * 0.6;
    out.axis = axis; out.base = base; out.round = { x: c.x + axis.x * d, y: c.y + axis.y * d };
  }
  return out;
}
export function selectionBox(f: Frame, cs: Contour[]): { x0: number; y0: number; x1: number; y1: number } | null {
  const b = contoursBounds(cs);
  if (!b) return null;
  const p = toScreen(f, { x: b.x0, y: b.y1 }), q = toScreen(f, { x: b.x1, y: b.y0 });
  return { x0: p.x - BOX, y0: p.y - BOX, x1: q.x + BOX, y1: q.y + BOX };
}
/** Where the grip of a guide line sits, in pixels: level lines have it on the right, upright ones at the top. */
const SIDE = 74, TOP = 74;
export function gripPlaces(f: Frame, lines: Guide[]): Map<string, Pt> {
  const out = new Map<string, Pt>(), level = lines.filter((g) => g.kind === 'level').map((g) => ({ id: g.id, x: f.w - SIDE, y: toScreen(f, { x: 0, y: g.at }).y })).sort((a, b) => a.y - b.y);
  // Lines that are close together get their grips next to each other.
  level.forEach((g, i) => { for (const o of level.slice(0, i)) if (g.y - o.y < 32 && o.x === g.x) g.x -= 32; out.set(g.id, { x: g.x, y: g.y }); });
  for (const g of lines) if (g.kind === 'upright') out.set(g.id, { x: toScreen(f, { x: guideX(g, toFont(f, { x: 0, y: TOP }).y), y: 0 }).x, y: TOP });
  return out;
}
/** The font's own heights as lines that can be moved. */
export const heightLines = (m: Metrics, hebrew: boolean): Guide[] => heightsOf(m, hebrew).flatMap((h) => (h.key ? [{ id: h.key, name: h.name, kind: 'level' as const, at: h.y }] : []));

export interface SceneProps { f: Frame; glyph: Glyph; out?: Out; metrics: Metrics; hebrew: boolean; guides: Guide[]; ghost: { d: string; line: boolean; w: number } | null; s: Pick<EditState, 'sel' | 'shapes' | 'tool' | 'active' | 'solid' | 'guide'>; snapped: Hit | null; labels?: boolean; children?: ReactNode; imageLocked?: boolean }
/** Draws the letter being edited. Used for the main view and for the magnifier. */
export function Scene({ f, glyph, out, metrics, hebrew, guides, ghost, s, snapped, labels = true, children }: SceneProps) {
  const { k } = f.v, o = toScreen(f, { x: 0, y: 0 }), T = `translate(${o.x} ${o.y}) scale(${k} ${k})`, cs = glyph.contours, moving = s.tool === 'guides', x0 = out?.contours.length ? out.originX : 0, adv = out?.contours.length ? out.advance : 0;
  const points = !s.solid && (s.tool === 'select' || s.tool === 'line' || s.tool === 'shape' || s.tool === 'knife'), sel = new Set(s.sel), img = glyph.image, corner = img && toScreen(f, { x: img.x, y: img.y }), grips = moving && labels ? gripPlaces(f, [...heightLines(metrics, hebrew), ...guides]) : null;
  return <>
    {heightsOf(metrics, hebrew).map(({ name, y, key }) => { const Y = toScreen(f, { x: 0, y }).y, on = moving && key === s.guide; return <g key={name}><line x1={0} x2={f.w} y1={Y} y2={Y} className={`guide ${y ? '' : 'base'} ${snapped?.y === y ? 'hot' : ''} ${on ? 'on' : ''}`} />{labels && <text x={8} y={Y - 5} className="guide-name">{name}</text>}</g>; })}
    {guides.map((g) => {
      const on = moving && g.id === s.guide, level = g.kind === 'level', at = (Y: number) => ({ x: toScreen(f, { x: guideX(g, toFont(f, { x: 0, y: Y }).y), y: 0 }).x, y: Y }), Y = toScreen(f, { x: 0, y: g.at }).y, a = level ? { x: 0, y: Y } : at(0), b = level ? { x: f.w, y: Y } : at(f.h), grip = grips?.get(g.id);
      return <g key={g.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`guide own ${(level ? snapped?.y === g.at : snapped?.guide === g.id) ? 'hot' : ''} ${on ? 'on' : ''}`} />
        {labels && <text x={level ? (grip ? grip.x - 18 : f.w - 8) : at(TOP - 6).x + (grip ? 16 : 6)} y={level ? Y - 5 : TOP - 6} textAnchor={level ? 'end' : undefined} className="guide-name own">{g.name}</text>}</g>;
    })}
    {!!adv && [x0, x0 + adv].map((x, i) => { const X = toScreen(f, { x, y: 0 }).x; return <line key={i} x1={X} x2={X} y1={0} y2={f.h} className="side" />; })}
    {img && corner && <image href={img.src} x={corner.x} y={corner.y} width={img.w * k} height={img.h * k} opacity={img.opacity} preserveAspectRatio="none" />}
    {ghost && <path d={ghost.d} transform={T} className={ghost.line ? 'ghost line' : 'ghost'} strokeWidth={ghost.w} />}
    {out && !!out.contours.length && <path d={out.d} transform={`translate(${o.x + x0 * k} ${o.y}) scale(${k})`} className={points || moving ? 'ink pale' : 'ink'} />}
    {points && !glyph.components && cs.map((c, i) => {
      const on = s.shapes.includes(i), d = toSvgPath([c]);
      return <g key={i}>
        {!c.closed && !c.stroke && <path d={d} transform={T} className="ink pale" />}
        <path d={d} transform={T} className={`src ${on ? 'on' : ''}`} vectorEffect="non-scaling-stroke" />
      </g>;
    })}
    {points && !glyph.components && s.tool !== 'knife' && s.sel.slice(0, 40).map((key) => {
      const [c, n] = parseKey(key), q = cs[c]?.nodes[n];
      if (!q) return null;
      const p = toScreen(f, q), g = s.sel.length === 1 ? gripsOf(f, cs[c], n) : {};
      return <g key={`h${key}`}>
        {[q.in, q.out].map((h, i) => { if (!h) return null; const e = toScreen(f, h); return <g key={i}><line x1={p.x} y1={p.y} x2={e.x} y2={e.y} className="arm" /><circle cx={e.x} cy={e.y} r={6} className="knob" /></g>; })}
        {g.bar && <g className="bar"><line x1={g.bar[0].x} y1={g.bar[0].y} x2={g.bar[1].x} y2={g.bar[1].y} /><circle cx={g.bar[0].x} cy={g.bar[0].y} r={7.500} /><circle cx={g.bar[1].x} cy={g.bar[1].y} r={7.500} /></g>}
        {g.round && <g className="bar"><circle cx={g.round.x} cy={g.round.y} r={8} className="ring" /><path d={`M${g.round.x - 3} ${g.round.y - 3}q0 6 6 6`} className="arc" /></g>}
      </g>;
    })}
    {points && !glyph.components && s.tool !== 'knife' && cs.map((c, i) => c.nodes.map((q, n) => {
      const p = toScreen(f, q), key = keyOf(i, n), on = sel.has(key), near = s.shapes.includes(i), r = on ? 7 : near ? 5.500 : 3.500;
      return q.smooth ? <circle key={key} cx={p.x} cy={p.y} r={r} className={`pt ${on ? 'on' : ''}`} /> : <rect key={key} x={p.x - r} y={p.y - r} width={r * 2} height={r * 2} rx={1.500} className={`pt ${on ? 'on' : ''}`} />;
    }))}
    {snapped?.x !== undefined && (() => { const X = toScreen(f, { x: snapped.x!, y: 0 }).x; return <line x1={X} x2={X} y1={0} y2={f.h} className="guide hot" />; })()}
    {[...heightLines(metrics, hebrew), ...guides].map((g, i, all) => (grips ? <Grip key={g.id} p={grips.get(g.id)!} on={g.id === s.guide} upright={g.kind === 'upright'} own={i >= all.length - guides.length} /> : null))}
    {children}
  </>;
}
const Grip = ({ p, on, own, upright }: { p: Pt; on: boolean; own?: boolean; upright?: boolean }) => <g className={`grip ${own ? 'own' : ''} ${on ? 'on' : ''}`} transform={`translate(${p.x} ${p.y})${upright ? ' rotate(90)' : ''}`}><circle r={12} /><path d="M-4 -2.500L0 -6.500L4 -2.500M-4 2.500L0 6.500L4 2.500" /></g>;
