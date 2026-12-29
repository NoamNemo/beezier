import type { Bounds, Contour, Node, Pt } from '../model/types';

export type Cubic = [Pt, Pt, Pt, Pt];
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const unit = (a: Pt): Pt => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** Signed turn from direction a to b, radians, positive = left. */
export const turn = (a: Pt, b: Pt) => Math.atan2(cross(a, b), dot(a, b));

export function segments(c: Contour): Cubic[] {
  const out: Cubic[] = [], n = c.nodes.length;
  for (let i = 0; i < (c.closed ? n : n - 1); i++) {
    const a = c.nodes[i], b = c.nodes[(i + 1) % n];
    out.push([a, a.out ?? a, b.in ?? b, b]);
  }
  return out;
}
export const isLine = (s: Cubic) => {
  const d = sub(s[3], s[0]), l = len(d);
  if (l < 1e-6) return dist(s[1], s[0]) < 1e-6 && dist(s[2], s[3]) < 1e-6;
  return Math.abs(cross(d, sub(s[1], s[0]))) / l < 0.05 && Math.abs(cross(d, sub(s[2], s[0]))) / l < 0.05;
};
export function evalCubic(s: Cubic, t: number): Pt {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * s[0].x + b * s[1].x + c * s[2].x + d * s[3].x, y: a * s[0].y + b * s[1].y + c * s[2].y + d * s[3].y };
}
export function split(s: Cubic, t: number): [Cubic, Cubic] {
  const p = lerp(s[0], s[1], t), q = lerp(s[1], s[2], t), r = lerp(s[2], s[3], t);
  const pq = lerp(p, q, t), qr = lerp(q, r, t), m = lerp(pq, qr, t);
  return [[s[0], p, pq, m], [m, qr, r, s[3]]];
}
/** Direction at the start (end=false) or end of a segment, skipping zero-length handles. */
export function tangent(s: Cubic, end = false): Pt {
  const o = end ? [s[3], s[2], s[1], s[0]] : s;
  for (let i = 1; i < 4; i++) if (dist(o[0], o[i]) > 1e-3) return unit(end ? sub(o[0], o[i]) : sub(o[i], o[0]));
  return { x: 1, y: 0 };
}
export function fromSegments(segs: Cubic[], closed: boolean): Contour {
  const nodes: Node[] = [];
  segs.forEach((s, i) => {
    const prev = i ? segs[i - 1] : closed ? segs[segs.length - 1] : undefined;
    nodes.push(makeNode(s[0], prev, s));
  });
  if (!closed && segs.length) nodes.push(makeNode(segs[segs.length - 1][3], segs[segs.length - 1], undefined));
  return { nodes, closed };
}
function makeNode(p: Pt, prev?: Cubic, next?: Cubic): Node {
  const n: Node = { x: p.x, y: p.y };
  if (prev && !isLine(prev)) n.in = { x: prev[2].x, y: prev[2].y };
  if (next && !isLine(next)) n.out = { x: next[1].x, y: next[1].y };
  if (prev && next && (n.in || n.out) && Math.abs(turn(tangent(prev, true), tangent(next))) < 0.1) n.smooth = true;
  return n;
}

/** Points along a contour. Curve chords stay short (<= maxChord), straight lines stay single edges. */
export function flatten(c: Contour, maxChord = 12, maxTurn = 0.07): Pt[] {
  const pts: Pt[] = [];
  const segs = segments(c);
  if (!segs.length && c.nodes.length) return [{ x: c.nodes[0].x, y: c.nodes[0].y }];
  for (const s of segs) {
    pts.push({ x: s[0].x, y: s[0].y });
    if (!isLine(s)) walk(s, 0);
  }
  if (!c.closed && segs.length) { const e = segs[segs.length - 1][3]; pts.push({ x: e.x, y: e.y }); }
  return pts;
  function walk(s: Cubic, depth: number) {
    const a = sub(s[1], s[0]), b = sub(s[2], s[1]), d = sub(s[3], s[2]);
    const bend = (len(a) && len(b) ? Math.abs(turn(a, b)) : 0) + (len(b) && len(d) ? Math.abs(turn(b, d)) : 0);
    const poly = len(a) + len(b) + len(d);
    if (depth > 9 || (poly <= maxChord && (bend <= maxTurn || poly < 0.6))) return;
    const [l, r] = split(s, 0.5);
    walk(l, depth + 1);
    pts.push({ x: l[3].x, y: l[3].y });
    walk(r, depth + 1);
  }
}
export function polyArea(p: Pt[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.y - q.x * p[i].y; }
  return a / 2;
}
export function reverse(c: Contour): Contour {
  return { ...c, nodes: c.nodes.map((n) => ({ ...n, in: n.out, out: n.in })).reverse() };
}
export function mapContour(c: Contour, f: (p: Pt) => Pt): Contour {
  return { ...c, nodes: c.nodes.map((n) => {
    const m: Node = { ...f(n) };
    if (n.in) m.in = f(n.in);
    if (n.out) m.out = f(n.out);
    if (n.smooth) m.smooth = true;
    if (n.w !== undefined) m.w = n.w;
    if (n.r !== undefined) m.r = n.r;
    return m;
  }) };
}
/** Affine map a*x + c*y + e, b*x + d*y + f; a mirrored shape is re-reversed by the caller if it matters. */
export const transform = (cs: Contour[], a: number, b: number, c: number, d: number, e: number, f: number) =>
  cs.map((k) => mapContour(k, (p) => ({ x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f })));

function roots(s: Cubic, k: 'x' | 'y'): number[] {
  const a = -s[0][k] + 3 * s[1][k] - 3 * s[2][k] + s[3][k], b = 2 * (s[0][k] - 2 * s[1][k] + s[2][k]), c = s[1][k] - s[0][k];
  if (Math.abs(a) < 1e-9) return Math.abs(b) < 1e-9 ? [] : [-c / b];
  const D = b * b - 4 * a * c;
  if (D < 0) return [];
  const q = Math.sqrt(D);
  return [(-b - q) / (2 * a), (-b + q) / (2 * a)];
}
export function extremaT(s: Cubic, margin = 1e-6) {
  return isLine(s) ? [] : [...roots(s, 'x'), ...roots(s, 'y')].filter((t) => t > margin && t < 1 - margin).sort((x, y) => x - y);
}
export function contoursBounds(cs: Contour[]): Bounds | null {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const put = (p: Pt, w: number) => {
    b.x0 = Math.min(b.x0, p.x - w); b.y0 = Math.min(b.y0, p.y - w);
    b.x1 = Math.max(b.x1, p.x + w); b.y1 = Math.max(b.y1, p.y + w);
  };
  for (const c of cs) {
    const w = c.stroke ? Math.max(...c.nodes.map((n) => n.w ?? c.stroke!.width)) / 2 : 0;
    c.nodes.forEach((n) => put(n, w));
    for (const s of segments(c)) extremaT(s).forEach((t) => put(evalCubic(s, t), w));
  }
  return b.x0 === Infinity ? null : b;
}
/** Adds on-curve points at horizontal/vertical extremes, as font renderers expect. */
export function addExtrema(c: Contour): Contour {
  const segs: Cubic[] = [];
  let changed = false;
  for (const s of segments(c)) {
    let rest = s, used = 0;
    for (const t of extremaT(s, 0.04)) {
      const u = (t - used) / (1 - used);
      if (u < 0.04 || u > 0.96) continue;
      const [l, r] = split(rest, u);
      if (dist(l[0], l[3]) < 4 || dist(r[0], r[3]) < 4) continue;
      segs.push(l); rest = r; used = t; changed = true;
    }
    segs.push(rest);
  }
  return changed ? { ...fromSegments(segs, c.closed), mode: c.mode, stroke: c.stroke } : c;
}
export function nearestOnCubic(s: Cubic, p: Pt): { t: number; d: number; p: Pt } {
  let best = { t: 0, d: Infinity, p: s[0] as Pt };
  const test = (t: number) => { const q = evalCubic(s, t), d = dist(p, q); if (d < best.d) best = { t, d, p: q }; };
  for (let i = 0; i <= 24; i++) test(i / 24);
  for (let h = 1 / 48; h > 1e-4; h /= 2) { const t = best.t; test(Math.max(0, t - h)); test(Math.min(1, t + h)); }
  return best;
}
