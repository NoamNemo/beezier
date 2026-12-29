/** Point and shape editing. Pure functions: every one returns new contours and leaves the old ones untouched. */
import type { Contour, Node, Pt } from './model/types';
import { add, Cubic, cross, dist, evalCubic, isLine, len, lerp, mul, nearestOnCubic, segments, split, sub, tangent, unit } from './geometry/curve';

export const keyOf = (c: number, n: number) => `${c}:${n}`;
export const parseKey = (k: string) => k.split(':').map(Number) as [number, number];
const put = (cs: Contour[], c: number, f: (k: Contour) => Contour) => cs.map((k, i) => (i === c ? f(k) : k));
export const setNode = (cs: Contour[], c: number, n: number, f: (n: Node) => Node) => put(cs, c, (k) => ({ ...k, nodes: k.nodes.map((q, i) => (i === n ? f(q) : q)) }));
const shift = (n: Node, d: Pt): Node => ({ ...n, x: n.x + d.x, y: n.y + d.y, ...(n.in ? { in: add(n.in, d) } : {}), ...(n.out ? { out: add(n.out, d) } : {}) });
const without = (n: Node, ...keys: (keyof Node)[]): Node => { const m = { ...n }; for (const k of keys) delete m[k]; return m; };

export function moveNodes(cs: Contour[], keys: Iterable<string>, d: Pt): Contour[] {
  const by = new Map<number, Set<number>>();
  for (const k of keys) { const [c, n] = parseKey(k); by.set(c, (by.get(c) ?? new Set()).add(n)); }
  return cs.map((k, c) => (by.has(c) ? { ...k, nodes: k.nodes.map((n, i) => (by.get(c)!.has(i) ? shift(n, d) : n)) } : k));
}
/** Drags a curve handle. On a smooth point the opposite handle keeps in line. */
export function moveHandle(cs: Contour[], c: number, n: number, which: 'in' | 'out', p: Pt, alone = false): Contour[] {
  return setNode(cs, c, n, (q) => {
    const other = which === 'in' ? 'out' : 'in', m: Node = { ...q, [which]: p };
    if (alone) delete m.smooth;
    else if (q.smooth && q[other]) { const l = dist(q[other]!, q), u = unit(sub(q, p)); m[other] = add(q, mul(u, l)); }
    return m;
  });
}
const around = (k: Contour, n: number): [Node | null, Node | null] => {
  const N = k.nodes.length;
  return [n > 0 || k.closed ? k.nodes[(n - 1 + N) % N] : null, n < N - 1 || k.closed ? k.nodes[(n + 1) % N] : null];
};
/** The curve runs through the point. `drawing`: this is the last point of a line in the making, so the next side curves on as well. */
export function toSmooth(cs: Contour[], c: number, n: number, drawing = false): Contour[] {
  return put(cs, c, (k) => {
    // A point that curves on one side only keeps that curve; the other side follows it.
    const q = k.nodes[n], [a, b] = around(k, n), u = unit(q.in && q.out ? sub(q.out, q.in) : q.in ? sub(q, q.in) : q.out ? sub(q.out, q) : a && b ? sub(b, a) : b ? sub(b, q) : a ? sub(q, a) : { x: 1, y: 0 });
    const m: Node = { ...without(q, 'r'), smooth: true };
    if (a) m.in = add(q, mul(u, -(q.in ? dist(q, q.in) : dist(q, a) / 3)));
    if (b) m.out = add(q, mul(u, q.out ? dist(q, q.out) : dist(q, b) / 3));
    else if (drawing && m.in) m.out = add(q, mul(u, dist(q, m.in)));
    return { ...k, nodes: k.nodes.map((x, i) => (i === n ? m : x)) };
  });
}
/** Straight on both sides. */
export const toStraight = (cs: Contour[], c: number, n: number) => setNode(cs, c, n, (q) => without(q, 'in', 'out', 'smooth'));
/** Breaks the curve at the point and keeps its shape: each handle now moves by itself. `drawing`: the curve ends here and the next side starts anew. */
export function toCorner(cs: Contour[], c: number, n: number, drawing = false): Contour[] {
  return put(cs, c, (k) => {
    const q = k.nodes[n], [a, b] = around(k, n), m = drawing ? without(q, 'smooth', 'out') : without(q, 'smooth');
    if (!m.in && !m.out && !drawing) { if (a) m.in = lerp(q, a.out ?? a, 1 / 3); if (b) m.out = lerp(q, b.in ?? b, 1 / 3); }
    return { ...k, nodes: k.nodes.map((x, i) => (i === n ? m : x)) };
  });
}
/** Makes one side of a corner straight, or gives it a handle to curve with. */
export const setSide = (cs: Contour[], c: number, n: number, which: 'in' | 'out', curved: boolean) => put(cs, c, (k) => {
  const q = k.nodes[n], [a, b] = around(k, n), to = which === 'in' ? a && (a.out ?? a) : b && (b.in ?? b), m = without(q, 'smooth', which);
  if (curved && to) m[which] = q[which] ?? lerp(q, to, 1 / 3);
  return { ...k, nodes: k.nodes.map((x, i) => (i === n ? m : x)) };
});
/** Adds a point on a side without changing the shape. */
export function insertNode(k: Contour, seg: number, t: number): Contour {
  const segs = segments(k), s = segs[seg], [l, r] = split(s, t), line = isLine(s), nodes = k.nodes.map((n) => ({ ...n })), a = nodes[seg], b = nodes[(seg + 1) % nodes.length];
  const mid: Node = { x: l[3].x, y: l[3].y };
  if (!line) { a.out = l[1]; mid.in = l[2]; mid.out = r[1]; b.in = r[2]; mid.smooth = true; }
  if (a.w !== undefined || b.w !== undefined) mid.w = Math.round((a.w ?? k.stroke!.width) * (1 - t) + (b.w ?? k.stroke!.width) * t);
  nodes.splice(seg + 1, 0, mid);
  return { ...k, nodes };
}
/** Removes points and stretches the neighbouring curves over the gap. Shapes that become too small disappear. */
export function removeNodes(cs: Contour[], keys: Iterable<string>): Contour[] {
  const by = new Map<number, number[]>();
  for (const x of keys) { const [c, n] = parseKey(x); by.set(c, [...(by.get(c) ?? []), n]); }
  return cs.flatMap((k, c) => {
    if (!by.has(c)) return [k];
    let nodes = k.nodes;
    for (const n of by.get(c)!.sort((a, b) => b - a)) {
      const N = nodes.length, q = nodes[n], open = !k.closed && (n === 0 || n === N - 1), ia = (n - 1 + N) % N, ib = (n + 1) % N, a = nodes[ia], b = nodes[ib];
      const next = nodes.map((x) => ({ ...x }));
      if (!open && N > 2 && (a.out || q.in || q.out || b.in)) {
        const l1 = dist(a, q) || 1, l2 = dist(q, b) || 1, f1 = (l1 + l2) / l1, f2 = (l1 + l2) / l2;
        next[ia].out = add(a, mul(sub(a.out ?? lerp(a, q, 1 / 3), a), f1));
        next[ib].in = add(b, mul(sub(b.in ?? lerp(b, q, 1 / 3), b), f2));
      }
      if (open && n === 0 && next[1]) delete next[1].in;
      if (open && n === N - 1 && next[N - 2]) delete next[N - 2].out;
      next.splice(n, 1);
      nodes = next;
    }
    const curved = nodes.some((q) => q.in || q.out);
    return nodes.length >= (k.closed ? (curved ? 2 : 3) : 2) ? [{ ...k, nodes }] : [];
  });
}
/** Pulls a side by its middle: the point under the finger follows, the ends stay. */
export function bend(k: Contour, seg: number, t: number, d: Pt): Contour {
  const s = segments(k)[seg], u = Math.min(0.85, Math.max(0.15, t)), c1 = 3 * (1 - u) ** 2 * u, c2 = 3 * (1 - u) * u * u, q = c1 * (1 - u) + c2 * u;
  const line = isLine(s), h1 = line ? lerp(s[0], s[3], 1 / 3) : s[1], h2 = line ? lerp(s[0], s[3], 2 / 3) : s[2], N = k.nodes.length, b = (seg + 1) % N;
  const o = add(h1, mul(d, (1 - u) / q)), i = add(h2, mul(d, u / q));
  return { ...k, nodes: k.nodes.map((n, j) => {
    let m = n;
    if (j === seg) { m = { ...m, out: o }; if (n.smooth && n.in) m.in = add(n, mul(unit(sub(n, o)), dist(n, n.in))); }
    if (j === b) { m = { ...m, in: i }; if (n.smooth && n.out) m.out = add(n, mul(unit(sub(n, i)), dist(n, n.out))); }
    return m;
  }) };
}
export interface Near { c: number; seg: number; t: number; d: number; p: Pt }
/** The side closest to a point. */
export function nearestSide(cs: Contour[], p: Pt, only?: (c: number) => boolean): Near | null {
  let best: Near | null = null;
  cs.forEach((k, c) => {
    if (only && !only(c)) return;
    segments(k).forEach((s, seg) => { const n = nearestOnCubic(s, p); if (!best || n.d < best.d) best = { c, seg, t: n.t, d: n.d, p: n.p }; });
  });
  return best;
}
const box = (x0: number, y0: number, x1: number, y1: number): [number, number, number, number] => [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
export function rectangle(a: Pt, b: Pt): Contour {
  const [x0, y0, x1, y1] = box(a.x, a.y, b.x, b.y);
  return { closed: true, nodes: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] };
}
export function ellipse(a: Pt, b: Pt): Contour {
  const [x0, y0, x1, y1] = box(a.x, a.y, b.x, b.y), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, k = 0.5523;
  const at = (x: number, y: number, tx: number, ty: number): Node => ({ x: cx + x * rx, y: cy + y * ry, in: { x: cx + (x - tx * k) * rx, y: cy + (y - ty * k) * ry }, out: { x: cx + (x + tx * k) * rx, y: cy + (y + ty * k) * ry }, smooth: true });
  return { closed: true, nodes: [at(1, 0, 0, 1), at(0, 1, -1, 0), at(-1, 0, 0, -1), at(0, -1, 1, 0)] };
}
/** Cuts lines where they cross a→b. Filled shapes are cut by the geometry engine instead. */
export function cutLines(cs: Contour[], a: Pt, b: Pt): Contour[] {
  const d = sub(b, a), side = (p: Pt) => cross(d, sub(p, a)), within = (p: Pt) => { const t = ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x * d.x + d.y * d.y || 1); return t > -0.02 && t < 1.02; };
  return cs.flatMap((k): Contour[] => {
    if (!k.stroke) return [k];
    const cuts: { seg: number; t: number }[] = [];
    segments(k).forEach((s: Cubic, seg) => {
      let p = side(s[0]);
      for (let i = 1; i <= 40; i++) {
        const q = side(evalCubic(s, i / 40));
        if (p === 0 || p * q < 0) {
          let lo = (i - 1) / 40, hi = i / 40;
          for (let j = 0; j < 20; j++) { const m = (lo + hi) / 2; if (side(evalCubic(s, m)) * p > 0) lo = m; else hi = m; }
          if (within(evalCubic(s, lo))) cuts.push({ seg, t: Math.min(0.999, Math.max(0.001, lo)) });
        }
        p = q;
      }
    });
    if (!cuts.length) return [k];
    let work = k;
    const marks: number[] = [];
    for (const c of cuts.sort((x, y) => y.seg - x.seg || y.t - x.t)) { work = insertNode(work, c.seg, cuts.some((x) => x !== c && x.seg === c.seg && x.t > c.t) ? c.t / Math.min(...cuts.filter((x) => x.seg === c.seg && x.t > c.t).map((x) => x.t)) : c.t); for (let i = 0; i < marks.length; i++) marks[i]++; marks.push(c.seg + 1); }
    marks.sort((x, y) => x - y);
    const N = work.nodes.length, runs: Node[][] = [];
    if (work.closed) marks.forEach((m, i) => { const e = i + 1 < marks.length ? marks[i + 1] : marks[0] + N, r: Node[] = []; for (let j = m; j <= e; j++) r.push(work.nodes[j % N]); runs.push(r); });
    else [0, ...marks].forEach((m, i) => runs.push(work.nodes.slice(m, (marks[i] ?? N - 1) + 1)));
    return runs.filter((r) => r.length > 1).map((r) => ({ ...work, closed: false, nodes: r.map((n, i) => (i === 0 ? without(n, 'in', 'smooth') : i === r.length - 1 ? without(n, 'out', 'smooth') : n)) }));
  });
}
/** The spot where the roundness handle of a corner sits: on the inside, along the middle of the angle. */
export function cornerAxis(k: Contour, n: number): { dir: Pt; turn: number } | null {
  const [a, b] = around(k, n), q = k.nodes[n];
  if (!a || !b) return null;
  const N = k.nodes.length, segs = segments(k), t0 = tangent(segs[(n - 1 + N) % N], true), t1 = tangent(segs[n]), dir = sub(t1, t0), l = len(dir), turn = Math.abs(Math.atan2(cross(t0, t1), t0.x * t1.x + t0.y * t1.y));
  return l < 0.05 || turn < 0.12 ? null : { dir: mul(dir, 1 / l), turn: q.smooth && turn < 0.35 ? 0 : turn };
}
/** Direction of the line at a point; the thickness bar stands square to it. */
export function lineDirection(k: Contour, n: number): Pt {
  const segs = segments(k), N = k.nodes.length;
  const a = n > 0 || k.closed ? tangent(segs[(n - 1 + N) % N], true) : null, b = n < N - 1 || k.closed ? tangent(segs[n]) : null;
  const s = a && b ? add(a, b) : a ?? b!;
  return len(s) < 0.05 ? { x: -(b ?? a)!.y, y: (b ?? a)!.x } : unit(s);
}
