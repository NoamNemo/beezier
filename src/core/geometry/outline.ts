import type { Bounds, Contour, Glyph, Outline, Project, Pt, Warning } from '../model/types';
import { addExtrema, contoursBounds, flatten, mapContour, polyArea, transform, turn, unit } from './curve';
import { difference, offset, segDist, strokePoly, union, offsetTopology } from './clip';
import { isVariable, ribbon, Tag } from './ribbon';
import { resolveFills } from './boolean';
import { refit } from './fit';
import { roundCorners } from './round';
import { autoBearings } from './spacing';
import { BASE_SPACING } from '../model/metrics';

const EMPTY = (advance: number): Outline => ({ contours: [], advance, bounds: null, originX: 0, lsb: 0, rsb: 0, thickness: 0, warnings: [] });

/** How far an accent moves up from its place above small letters. Curves that overshoot a guide line count as level with it. */
function lift(top: number, p: Project) {
  const m = p.metrics, line = [m.xh, m.cap, m.asc].find((y) => Math.abs(top - y) < 22);
  return Math.max((line ?? top) - m.xh, 0);
}
/** Source shapes with accents and other components placed. */
export function sourceContours(p: Project, char: string, depth = 0): Contour[] {
  const g = p.glyphs[char];
  if (!g) return [];
  if (!g.components || depth > 3) return g.contours;
  let base: Contour[] = [];
  const out: Contour[] = [];
  for (const k of g.components) {
    let cs = sourceContours(p, k.char, depth + 1);
    if (k.stripDot) cs = stripDot(cs);
    let dx = k.dx, dy = k.dy;
    if (k.role === 'base') base = cs;
    else {
      const b = contoursBounds(base), m = contoursBounds(cs);
      if (b && m) {
        dx += (b.x0 + b.x1) / 2 - (m.x0 + m.x1) / 2;
        if (k.role === 'mark-top') dy += lift(b.y1, p);
      }
    }
    out.push(...(dx || dy ? transform(cs, 1, 0, 0, 1, dx, dy) : cs));
  }
  return [...out, ...g.contours];
}
function stripDot(cs: Contour[]) {
  if (cs.length < 2) return cs;
  const b = cs.map((c) => contoursBounds([c])!), all = contoursBounds(cs)!;
  const cut = all.y0 + (all.y1 - all.y0) * 0.6;
  const rest = cs.filter((_, i) => b[i].y0 < cut);
  return rest.length ? rest : cs;
}
const topology = (polys: Pt[][]) => { let o = 0, h = 0; for (const p of polys) if (polyArea(p) > 0) o++; else h++; return `${o}/${h}`; };

/** Groups outer shapes with their holes, left to right, when the groups do not overlap horizontally. */
function columns(polys: Pt[][]): Pt[][][] | null {
  const items = polys.filter((p) => polyArea(p) > 0).map((p) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), polys: [p] })).sort((a, b) => a.x0 - b.x0);
  if (items.length < 2) return null;
  for (let i = 1; i < items.length; i++) if (items[i].x0 <= items[i - 1].x1) return null;
  for (const h of polys) if (polyArea(h) <= 0) items.find((k) => h[0].x >= k.x0 && h[0].x <= k.x1)?.polys.push(h);
  return items.map((k) => k.polys);
}
const squash = (polys: Pt[][], v: number) => (v === 1 ? polys : polys.map((p) => p.map((q) => ({ x: q.x, y: q.y / v }))));
/** Grows by d sideways and by d*v up and down. */
const grow = (polys: Pt[][], d: number, v: number): Pt[][] => (v === 1 ? offset(polys, d) : offset(squash(polys, v), d).map((p) => p.map((q) => ({ x: q.x, y: q.y * v }))));
/** What stays the same for every weight, so sliders respond quickly. */
const facts = new WeakMap<Pt[][], { cols: Pt[][][] | null; top: string; margin: Map<number, number> }>();
/**
 * Changes stroke weight. Crowded letters first get thinner horizontals, as in professionally drawn
 * bold fonts; only if that is not enough does the letter take less weight. Holes never close and
 * strokes never vanish.
 */
type Weighted = { polys: Pt[][]; limited: boolean; /** Where a corner went, given its direction. */ move(p: Pt, dir: Pt): Pt };
const still = (polys: Pt[][]): Weighted => ({ polys, limited: false, move: (p) => p });
function applyWeight(polys: Pt[][], d: number): Weighted {
  let f = facts.get(polys);
  if (!f) facts.set(polys, (f = { cols: columns(polys), top: topology(polys), margin: new Map() }));
  const { cols, top } = f, sign = Math.sign(d);
  if (cols) {
    // Side-by-side parts (quotes, dots) keep their distance.
    const done = cols.map((c) => applyWeight(c, d));
    return { polys: done.flatMap((r, i) => r.polys.map((p) => p.map((q) => ({ x: q.x + i * d * 1.7, y: q.y })))), limited: done.some((r) => r.limited),
      move: (p, dir) => { const i = Math.max(0, cols.findIndex((c) => c.some((q) => q.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < 1)))), m = done[i].move(p, dir); return { x: m.x + i * d * 1.7, y: m.y }; } };
  }
  if (!f.margin.has(sign)) f.margin.set(sign, offsetTopology(polys, sign * 7) === top ? sign * 7 : 0);
  const margin = f.margin.get(sign)!, ok = (dd: number, v: number) => (dd + margin ? offsetTopology(squash(polys, v), dd + margin) === top : true);
  const search = (good: number, bad: number, test: (x: number) => boolean) => { for (let i = 0; i < 6; i++) { const m = (good + bad) / 2; if (test(m)) good = m; else bad = m; } return good; };
  const natural = d > 0 ? 0.9 : 1, result = (dd: number, v: number, limited: boolean): Weighted => ({ polys: dd ? grow(polys, dd, v) : polys, limited, move: (p, dir) => ({ x: p.x + dir.x * dd, y: p.y + dir.y * dd * v }) });
  if (ok(d, natural)) return result(d, natural, false);
  const least = 0.3;
  if (ok(d, least)) return result(d, search(least, natural, (v) => ok(d, v)), false);
  return result(search(0, d, (x) => ok(x, least)), least, true);
}

export interface ShapeOptions { weight: number; round: number; roundOuter: boolean; roundInner: boolean; keepHeight: boolean;
  /** Height of the main body when the letter also reaches above or below it (b, h, p, y): it must stay put too. */
  body?: number }
type Shaped = { contours: Contour[]; warnings: Warning[] };
const cache = new WeakMap<Contour[], Map<string, Shaped>>();
/** source -> merge overlaps -> weight -> rounding. Pure geometry, no spacing. Results are reused while the drawing is unchanged. */
export function shape(src: Contour[], o: ShapeOptions): Shaped {
  let m = cache.get(src);
  if (!m) cache.set(src, (m = new Map()));
  const key = JSON.stringify(o);
  let r = m.get(key);
  if (!r) { if (m.size > 6) m.clear(); m.set(key, (r = build(src, o))); }
  return r;
}
interface Parts { clean: Contour[]; failed: boolean; body: Pt[][]; full?: { polys: Pt[][]; at: (Tag & { dir: ReturnType<typeof cornerDir> })[] } }
const parts = new WeakMap<Contour[], Parts>();
function partsOf(src: Contour[]): Parts {
  let p = parts.get(src);
  if (p) return p;
  const fills = src.filter((c) => !c.stroke);
  let clean: Contour[], failed = false;
  try { clean = resolveFills(fills); } catch { failed = true; clean = union(fills.filter((c) => c.closed).map((c) => flatten(c))).map((q) => refit(q)); }
  parts.set(src, (p = { clean, failed, body: clean.map((c) => flatten(c)) }));
  return p;
}
function build(src: Contour[], o: ShapeOptions): Shaped {
  const warnings: Warning[] = [], known = partsOf(src), { clean, body } = known;
  const strokes = src.filter((c) => c.stroke), fills = src.filter((c) => !c.stroke);
  let out: Contour[];
  if (known.failed) warnings.push('boolean-failed');
  let tags: Tag[] = fills.flatMap((c) => c.nodes.flatMap((n) => (n.r !== undefined ? [{ x: n.x, y: n.y, r: n.r }] : [])));
  if (!strokes.length && !o.weight) out = clean;
  else {
    // Pen strokes simply get a thinner pen; that keeps joints crisp. Everything else is offset.
    const thin = (c: Contour) => (o.weight < 0 ? Math.max(0.12, 1 + o.weight / Math.max(1, c.stroke!.width)) : 1);
    const lines = strokes.map((c) => ({ c, line: flatten(c), closed: c.closed && c.nodes.length > 2, width: c.stroke!.width * thin(c), cap: c.stroke!.cap, hole: c.mode === 'hole' }));
    const pen = (m: boolean) => lines.filter((l) => l.hole === m).flatMap((l) => {
      const others = lines.filter((k) => k !== l && k.hole === m);
      if (!isVariable(l.c)) return strokePoly(l, others);
      const rb = ribbon(l.c, thin(l.c), (p) => others.some((k) => { for (let i = 0; i < k.line.length - (k.closed ? 0 : 1); i++) if (segDist(p, k.line[i], k.line[(i + 1) % k.line.length]) < (k.width / 2) * 0.9) return true; return false; }));
      tags.push(...rb.tags);
      return union(rb.polys).filter((p) => Math.abs(polyArea(p)) > 2);
    });
    const b0 = contoursBounds([...clean, ...strokes.filter((c) => c.mode !== 'hole')]);
    let polys = body, w = still(body);
    // A rounded corner keeps its centre when the stroke grows; a sharp one stays sharp.
    const grown = (t: Tag, dir: Pt & { s: number }): Tag => ({ ...w.move(t, dir), r: t.r > 0 ? Math.max(0, t.r + (o.weight / 2) * dir.s) : 0 });
    if (o.weight < 0) {
      if (body.length) {
        const own = tags.map((t) => ({ ...t, dir: cornerDir(body, t) }));
        w = applyWeight(body, o.weight / 2);
        tags = own.flatMap((t) => (t.dir ? [grown(t, t.dir)] : []));
      }
      polys = difference(union([...w.polys, ...pen(false)]), pen(true));
    } else {
      if (!known.full) { const all = difference(union([...body, ...pen(false)]), pen(true)); known.full = { polys: all, at: tags.map((t) => ({ ...t, dir: cornerDir(all, t) })) }; }
      const { at } = known.full;
      polys = known.full.polys;
      if (o.weight && polys.length) { w = applyWeight(polys, o.weight / 2); polys = w.polys; }
      tags = at.flatMap((t) => (t.dir ? [grown(t, t.dir)] : []));
    }
    if (o.weight && polys.length) {
      const b1 = contoursBounds(polys.map(asContour));
      if (w.limited) warnings.push('weight-limited');
      if (b0 && b1) {
        const fix = o.keepHeight && b0.y1 - b0.y0 > 250 ? heightKeeper(b0, b1, o.body) : (y: number) => y;
        const put = (q: Pt): Pt => ({ x: q.x - b1.x0 + b0.x0, y: fix(q.y) });
        polys = polys.map((p) => p.map(put));
        tags = tags.map((t) => ({ ...put(t), r: t.r }));
      }
    }
    out = polys.filter((p) => Math.abs(polyArea(p)) > 20).map((p) => refit(p, 0.5));
  }
  if (o.round > 0 || tags.some((t) => t.r > 0)) {
    out = out.map((c) => roundCorners(c, (p, turn) => {
      let best: Tag | null = null, d = 4;
      for (const t of tags) { const k = Math.hypot(t.x - p.x, t.y - p.y); if (k < d) { d = k; best = t; } }
      return best ? best.r : (turn > 0 ? o.roundOuter : o.roundInner) ? o.round : 0;
    }));
  }
  return { contours: out.map(addExtrema), warnings };
}
/** The way a corner moves per unit of growth; s = +1 for outer corners, -1 for inner ones. */
function cornerDir(polys: Pt[][], t: Pt): (Pt & { s: number }) | null {
  let best: { p: Pt[]; i: number } | null = null, d = 1.5;
  for (const p of polys) p.forEach((q, i) => { const k = Math.hypot(q.x - t.x, q.y - t.y); if (k < d) { d = k; best = { p, i }; } });
  if (!best) return null;
  const { p, i } = best as { p: Pt[]; i: number }, n = p.length, v = p[i];
  let a = i, b = i;
  for (let k = 0; k < n && Math.hypot(p[a].x - v.x, p[a].y - v.y) < 1; k++) a = (a - 1 + n) % n;
  for (let k = 0; k < n && Math.hypot(p[b].x - v.x, p[b].y - v.y) < 1; k++) b = (b + 1) % n;
  const u = unit({ x: v.x - p[a].x, y: v.y - p[a].y }), w = unit({ x: p[b].x - v.x, y: p[b].y - v.y }), k = turn(u, w), m = unit({ x: u.y + w.y, y: -u.x - w.x }), l = 1 / Math.max(0.2, Math.cos(k / 2));
  return { x: m.x * l, y: m.y * l, s: Math.sign(k) };
}
/** Puts every guide line back where it was after the strokes got thicker or thinner. */
function heightKeeper(b0: Bounds, b1: Bounds, body?: number) {
  const up = b1.y1 - b0.y1, down = b0.y0 - b1.y0, pts: [number, number][] = [[b1.y0, b0.y0]];
  if (body && b0.y0 < -60) pts.push([-down, 0]);
  if (body && b0.y1 > body + 60) pts.push([body + up, body]);
  pts.push([b1.y1, b0.y1]);
  return (y: number) => {
    let i = 1;
    while (i < pts.length - 1 && y > pts[i][0]) i++;
    const [a, A] = pts[i - 1], [b, B] = pts[i];
    return A + ((y - a) * (B - A)) / (b - a || 1);
  };
}
const asContour = (nodes: Pt[]): Contour => ({ nodes, closed: true });

export function thicknessOf(cs: Contour[]) {
  let a = 0, per = 0;
  for (const c of cs) { const p = flatten(c, 30, 0.2); a += polyArea(p); p.forEach((q, i) => { const n = p[(i + 1) % p.length]; per += Math.hypot(n.x - q.x, n.y - q.y); }); }
  return per ? (2 * a) / per : 0;
}
export function shapeOptions(p: Project, g: Glyph): ShapeOptions {
  const s = p.style;
  return { weight: s.weight + (g.weight ?? 0), round: g.round ?? s.round, roundOuter: s.roundOuter, roundInner: s.roundInner, keepHeight: s.keepHeight, body: /[a-zß-öø-ÿđłıœ]/.test(g.char) ? p.metrics.xh : g.char === 'ל' ? p.metrics.heb : undefined };
}
const flat = (cs: Contour[]) => cs.map((c) => flatten(c, 40, 0.3));
const stripped = new WeakMap<Contour[], Contour[]>();
function dotless(cs: Contour[]) { let r = stripped.get(cs); if (!r) stripped.set(cs, (r = stripDot(cs))); return r; }

const ownSpacing = (p: Project, g: Glyph) => g.spacing && { l: g.spacing.l + p.style.spacing - BASE_SPACING, r: g.spacing.r + p.style.spacing - BASE_SPACING };

/** The outline that is shown and exported: x = 0 is the start of the letter's space. */
export function computeOutline(p: Project, char: string): Outline {
  const g = p.glyphs[char];
  if (char === ' ' || char === '\u00a0') return EMPTY(p.style.space);
  if (!g) return EMPTY(500);
  if (g.components) return composed(p, g);
  if (!g.contours.length) return EMPTY(500);
  const { contours, warnings } = shape(g.contours, shapeOptions(p, g)), b = contoursBounds(contours);
  if (!b) return EMPTY(500);
  const space = ownSpacing(p, g) ?? autoBearings(flat(contours), b, p.metrics, p.style.spacing, char);
  return finish(contours, b, b, space, warnings);
}
/** Base and accents are thickened separately, then assembled, so a bold accent never eats into its letter. */
function composed(p: Project, g: Glyph): Outline {
  const parts: Contour[] = [], warnings: Warning[] = [];
  let bb: ReturnType<typeof contoursBounds> = null, space = ownSpacing(p, g);
  for (const k of g.components!) {
    const kg = p.glyphs[k.char];
    if (!kg?.contours.length) continue;
    const src = k.stripDot ? dotless(kg.contours) : kg.contours;
    const o = shapeOptions(p, { ...kg, weight: k.role === 'base' ? g.weight ?? kg.weight : kg.weight, round: g.round ?? kg.round });
    const s = shape(src, o), b = contoursBounds(s.contours);
    if (!b) continue;
    warnings.push(...s.warnings);
    let { dx, dy } = k;
    if (k.role === 'base') {
      bb = b;
      space ??= ownSpacing(p, kg) ?? autoBearings(flat(s.contours), b, p.metrics, p.style.spacing, k.char);
    } else if (bb) {
      dx += (bb.x0 + bb.x1) / 2 - (b.x0 + b.x1) / 2;
      if (k.role === 'mark-top') dy += lift(bb.y1, p) + Math.max(0, o.weight / 2);
    }
    parts.push(...(dx || dy ? transform(s.contours, 1, 0, 0, 1, dx, dy) : s.contours));
  }
  if (g.contours.length) parts.push(...shape(g.contours, shapeOptions(p, g)).contours);
  const b = contoursBounds(parts);
  if (!b || !bb) return EMPTY(500);
  // Merge only when a part touches the letter (cedilla, ogonek).
  const polys = flat(parts), merged = union(polys).length !== polys.length ? resolveFills(parts.map((c, i) => ({ ...c, mode: polyArea(polys[i]) > 0 ? 'solid' as const : 'hole' as const }))) : parts;
  // Wide accents on narrow letters (ï) may stick out only a little.
  const room = 15, l = Math.max(space!.l, bb.x0 - b.x0 - room), r = Math.max(space!.r, b.x1 - bb.x1 - room);
  return finish(merged, b, bb, { l: Math.round(l), r: Math.round(r) }, [...new Set(warnings)]);
}
function finish(cs: Contour[], b: Bounds, ref: Bounds, space: { l: number; r: number }, warnings: Warning[]): Outline {
  const shift = space.l - ref.x0;
  return {
    contours: cs.map((c) => mapContour(c, (q) => ({ x: q.x + shift, y: q.y }))),
    advance: Math.max(0, Math.round(ref.x1 - ref.x0 + space.l + space.r)),
    bounds: { ...b, x0: b.x0 + shift, x1: b.x1 + shift },
    originX: -shift, lsb: space.l, rsb: space.r, thickness: thicknessOf(cs), warnings,
  };
}
export { toSvgPath } from './outline-path';
