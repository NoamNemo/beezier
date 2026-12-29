import type { Contour, Pt } from '../model/types';
import { add, Cubic, dist, evalCubic, isLine, len, mul, segments, sub, tangent, turn, unit } from './curve';

/** A corner of the outline that has its own roundness. */
export interface Tag extends Pt { r: number }
export interface Ribbon { polys: Pt[][]; tags: Tag[] }
export const isVariable = (c: Contour) => !!c.stroke && c.nodes.some((n) => n.w !== undefined || n.r !== undefined);
const left = (t: Pt): Pt => ({ x: -t.y, y: t.x });

/**
 * Thickness between points: smooth through curve points, never beyond what the user picked
 * (Fritsch–Carlson), and an even taper from corner to corner so straight strokes keep straight sides.
 */
function taper(length: number[], w: number[], sharp: boolean[]) {
  const n = w.length, m = length.length, d = length.map((l, i) => (w[(i + 1) % n] - w[i]) / (l || 1));
  const mid = (a: number, b: number) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b)), node = (i: number) => mid(d[(i - 1 + m) % m], d[i % m]);
  const end = (k: number, other: number) => { const v = (3 * k - other) / 2; return v * k <= 0 ? 0 : Math.abs(v) > 3 * Math.abs(k) ? 3 * k : v; };
  return length.map((l, i) => {
    const j = (i + 1) % n, k = d[i], even = sharp[i] && sharp[j], a = even ? k : sharp[i] ? end(k, node(j)) : node(i), b = even ? k : sharp[j] ? end(k, node(i)) : node(j);
    return { even, at: (s: number) => { const t = l ? s / l : 0, q = t * t, c = q * t; return w[i] * (2 * c - 3 * q + 1) + a * l * (c - 2 * q + t) + w[j] * (3 * q - 2 * c) + b * l * (c - q); } };
  });
}
function direction(s: Cubic, t: number): Pt {
  if (t < 1e-6) return tangent(s);
  if (t > 1 - 1e-6) return tangent(s, true);
  const u = 1 - t, d = add(add(mul(sub(s[1], s[0]), u * u), mul(sub(s[2], s[1]), 2 * u * t)), mul(sub(s[3], s[2]), t * t));
  return len(d) < 1e-6 ? unit(sub(s[3], s[0])) : unit(d);
}
/** Walks a segment by distance. */
function walker(c: Cubic) {
  const line = isLine(c), N = line ? 48 : 160, cum = [0];
  for (let i = 1, p: Pt = c[0]; i <= N; i++) { const q = evalCubic(c, i / N); cum.push(cum[i - 1] + dist(p, q)); p = q; }
  const L = cum[N];
  const t = (s: number) => { if (s <= 0) return 0; if (s >= L) return 1; let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] < s) a = m; else b = m; } return (a + (s - cum[a]) / (cum[b] - cum[a] || 1)) / N; };
  return { L, line, at: (s: number) => evalCubic(c, t(s)), dir: (s: number) => direction(c, t(s)) };
}
/**
 * Direction the pen faces. A curve that arrives at a point without a handle bends endlessly tight in
 * its last few units; turning the pen with it would leave a nick, so there the turn is carried on evenly.
 */
function facing(c: Cubic, w: ReturnType<typeof walker>, w0: number, w1: number) {
  if (w.line) return w.dir;
  const a = dist(c[0], c[1]) < 0.5 ? Math.min(w0 * 0.6, w.L * 0.3) : 0, b = dist(c[2], c[3]) < 0.5 ? Math.min(w1 * 0.6, w.L * 0.3) : 0, spin = (v: Pt, k: number): Pt => ({ x: v.x * Math.cos(k) - v.y * Math.sin(k), y: v.x * Math.sin(k) + v.y * Math.cos(k) });
  const carry = (from: number, back: number) => { const v = w.dir(from), k = turn(w.dir(back), v) / Math.abs(from - back); return (s: number) => spin(v, k * Math.abs(s - from)); };
  const first = a > 1 ? carry(a, a * 1.4) : null, last = b > 1 ? carry(w.L - b, w.L - b * 1.4) : null;
  return (s: number) => (first && s < a ? first(s) : last && s > w.L - b ? last(s) : w.dir(s));
}
/** Where two lines meet, as distances along each. */
function meet(a: Pt, u: Pt, b: Pt, v: Pt) {
  const k = u.x * v.y - u.y * v.x, d = sub(b, a);
  return Math.abs(k) < 1e-6 ? null : { u: (d.x * v.y - d.y * v.x) / k, v: (d.x * u.y - d.y * u.x) / k };
}
/** First crossing of two paths that start near the same corner. */
function crossing(a: Pt[], b: Pt[], reach: number): Pt | null {
  for (let i = 1, la = 0; i < a.length && la < reach; la += dist(a[i], a[i - 1]), i++) for (let j = 1, lb = 0; j < b.length && lb < reach; lb += dist(b[j], b[j - 1]), j++) {
    const u = sub(a[i], a[i - 1]), v = sub(b[j], b[j - 1]), m = meet(a[i - 1], u, b[j - 1], v);
    if (m && m.u >= 0 && m.u <= 1 && m.v >= 0 && m.v <= 1) return add(a[i - 1], mul(u, m.u));
  }
  return null;
}
/**
 * Outline of a line whose thickness changes from point to point. Built from small triangles,
 * so tight bends and loops can never punch holes into it.
 */
export function ribbon(c: Contour, thin: number, lands: (p: Pt) => boolean): Ribbon {
  const st = c.stroke!, round = st.cap === 'round', polys: Pt[][] = [], tags: Tag[] = [];
  const W = c.nodes.map((n) => Math.max(2, (n.w ?? st.width) * thin)), R = (i: number) => { const r = c.nodes[i].r; return r !== undefined ? r * thin : round ? W[i] / 2 : 0; };
  const ccw = (...p: Pt[]) => { let a = 0; p.forEach((q, i) => { const n = p[(i + 1) % p.length]; a += q.x * n.y - n.x * q.y; }); if (Math.abs(a) > 1e-6) polys.push(a > 0 ? p : p.reverse()); };
  const segs = segments(c), n = c.nodes.length, m = segs.length, walk = segs.map(walker), length = walk.map((w) => w.L);
  if (n < 2 || length.reduce((a, b) => a + b, 0) < 3) {
    const p = c.nodes[0], h = W[0] / 2, box = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => ({ x: p.x + x, y: p.y + y }));
    box.forEach((q) => tags.push({ ...q, r: Math.min(R(0), h) }));
    return { polys: [box], tags };
  }
  const bend = c.nodes.map((_, i) => (!c.closed && (i === 0 || i === n - 1) ? 0 : turn(tangent(segs[(i - 1 + m) % m], true), tangent(segs[i % m]))));
  const width = taper(length, W, c.nodes.map((_, i) => (!c.closed && (i === 0 || i === n - 1)) || Math.abs(bend[i]) > 0.3));
  /** Both sides of every segment, and the way they run at its two ends. */
  const sides = segs.map((s, i) => {
    const w = walk[i], face = facing(s, w, W[i], W[(i + 1) % n]), curl = w.line ? 0 : Math.abs(turn(sub(s[1], s[0]), sub(s[2], s[1]))) + Math.abs(turn(sub(s[2], s[1]), sub(s[3], s[2])));
    const both = (d: number): [Pt, Pt] => { const p = w.at(d), v = mul(left(face(d)), width[i].at(d) / 2); return [add(p, v), sub(p, v)]; };
    const n0 = w.line && width[i].even ? 1 : Math.min(240, Math.max(8, Math.ceil(Math.max(w.L / 8, curl / 0.06)))), ds = [0];
    // Where the line turns almost on the spot, steps get as small as the turn needs.
    const walkTo = (a: number, b: number, depth: number) => { if (depth && !w.line && Math.abs(turn(face(a), face(b))) > 0.1) { const m = (a + b) / 2; walkTo(a, m, depth - 1); walkTo(m, b, depth - 1); } else ds.push(b); };
    for (let k = 1; k <= n0; k++) walkTo((w.L * (k - 1)) / n0, (w.L * k) / n0, 9);
    const pts = ds.map(both), steps = pts.length - 1;
    for (let k = 1; k <= steps; k++) { const [a, b] = pts[k - 1], [e, f] = pts[k]; ccw(a, b, f); ccw(a, f, e); }
    const e = Math.min(1, w.L / 20), run = (from: number, to: number, face: Pt) => { const p = both(from), q = both(to); return [0, 1].map((k) => { const v = unit(sub(q[k], p[k])); return v.x * face.x + v.y * face.y > 0.5 ? v : face; }) as [Pt, Pt]; };
    return { pts, start: run(0, e, face(0)), end: run(w.L - e, w.L, face(w.L)), t0: face(0), t1: face(w.L) };
  });
  // Corners between two segments.
  for (let i = c.closed ? 0 : 1; i < (c.closed ? n : n - 1); i++) {
    const a = sides[(i - 1 + m) % m], b = sides[i % m], k = turn(a.t1, b.t0), p = c.nodes[i], h = W[i] / 2;
    if (Math.abs(k) < 1e-4) continue;
    const o = k > 0 ? 1 : 0, A = a.pts[a.pts.length - 1][o], B = b.pts[0][o], x = meet(A, a.end[o], B, b.start[o]), far = h * 5;
    // The filling reaches a little into both parts: pieces that only touch could leave a hairline gap.
    const out = unit(sub(mul(add(A, B), 0.5), p)), q = sub(p, mul(out, Math.min(h * 0.5, 3)));
    if (Math.abs(k) < 0.02 || !x || x.u < 0 || x.v > 0 || x.u > far || -x.v > far) { ccw(q, A, p); ccw(q, p, B); ccw(q, A, B); continue; }
    const tip = add(A, mul(a.end[o], x.u));
    ccw(q, A, tip); ccw(q, tip, B);
    // Outside and inside of a rounded corner share one centre, so the line keeps its thickness.
    tags.push({ ...tip, r: R(i) });
    const inner = crossing(a.pts.map((q) => q[1 - o]).reverse(), b.pts.map((q) => q[1 - o]), h * 6);
    if (inner) tags.push({ ...inner, r: Math.max(0, R(i) - W[i]) });
  }
  if (!c.closed) {
    const ys = c.nodes.map((q) => q.y), lo = Math.min(...ys), hi = Math.max(...ys);
    for (const i of [0, n - 1]) {
      const p = c.nodes[i], h = W[i] / 2, last = i > 0, s = sides[last ? m - 1 : 0];
      if (lands(p)) continue;
      const [a, b] = last ? s.pts[s.pts.length - 1] : s.pts[0], t = last ? s.t1 : mul(s.t0, -1), [u, v] = last ? s.end : (s.start.map((q) => mul(q, -1)) as [Pt, Pt]);
      // A fully round end is a half circle.
      if (R(i) >= h * 0.98) {
        const from = sub(a, p), N = Math.max(12, Math.ceil(h / 3)), arc = Array.from({ length: N + 1 }, (_, k) => { const v = (Math.PI * k) / N, side = Math.cos(v), out = Math.sin(v) * h; return { x: p.x + from.x * side + t.x * out, y: p.y + from.y * side + t.y * out }; });
        for (let k = 1; k <= N; k++) ccw(sub(p, mul(t, Math.min(h * 0.5, 3))), arc[k - 1], arc[k]);
        continue;
      }
      const steep = Math.abs(t.y), edge = p.y < lo + 12 || p.y > hi - 12;
      // Each side runs on in its own direction until the end of the line.
      const reach = (q: Pt, d: Pt, e: number) => add(q, mul(d, e / Math.max(0.3, d.x * t.x + d.y * t.y)));
      let A = reach(a, u, h), B = reach(b, v, h);
      // Printed-style ends: diagonal strokes are cut level with the guide line.
      if (st.cap === 'flat' && c.nodes[i].r === undefined && steep > 0.6 && steep < 0.999 && edge) { const y = p.y + Math.sign(t.y) * h; A = add(a, mul(u, (y - a.y) / u.y)); B = add(b, mul(v, (y - b.y) / v.y)); }
      else if (st.cap === 'butt') { A = a; B = b; }
      if (A !== a) ccw(a, b, B, A);
      const r = R(i);
      tags.push({ ...A, r }, { ...B, r });
    }
  }
  return { polys, tags };
}
