import type { Contour, Pt } from '../model/types';
import { add, Cubic, dist, dot, evalCubic, fromSegments, len, mul, sub, turn, unit, lerp } from './curve';

/** Least-squares Bézier fitting (Schneider, Graphics Gems I) with fixed end tangents. */
export function fitCurve(p: Pt[], t0: Pt, t1: Pt, tol: number, depth = 0): Cubic[] {
  const n = p.length, a = p[0], b = p[n - 1];
  const line = (): Cubic => { const d = dist(a, b) / 3; return [a, add(a, mul(t0, d)), add(b, mul(t1, d)), b]; };
  if (n === 2) return [line()];
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + dist(p[i], p[i - 1]));
  const total = u[n - 1];
  if (total < 1e-9) return [line()];
  u = u.map((v) => v / total);
  let best: Cubic = line(), worst = Infinity, at = n >> 1;
  for (let k = 0; k < 6; k++) {
    const c = solve(p, u, t0, t1);
    let e = 0, w = n >> 1;
    for (let i = 1; i < n - 1; i++) { const d = dist(evalCubic(c, u[i]), p[i]); if (d > e) { e = d; w = i; } }
    if (e < worst) { worst = e; best = c; at = w; }
    if (e < tol) return [c];
    if (e > tol * 12) break;
    u = u.map((t, i) => (i && i < n - 1 ? newton(c, p[i], t) : t));
  }
  if (depth > 12 || n < 4) return [best];
  at = Math.max(1, Math.min(n - 2, at));
  const m = unit(sub(p[Math.min(n - 1, at + 1)], p[at - 1]));
  return [...fitCurve(p.slice(0, at + 1), t0, mul(m, -1), tol, depth + 1), ...fitCurve(p.slice(at), m, t1, tol, depth + 1)];
}
function solve(p: Pt[], u: number[], t0: Pt, t1: Pt): Cubic {
  const a = p[0], b = p[p.length - 1];
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < p.length; i++) {
    const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t;
    const A = mul(t0, b1), B = mul(t1, b2);
    c00 += dot(A, A); c01 += dot(A, B); c11 += dot(B, B);
    const r = sub(p[i], add(mul(a, b0 + b1), mul(b, b2 + b3)));
    x0 += dot(A, r); x1 += dot(B, r);
  }
  const det = c00 * c11 - c01 * c01, L = dist(a, b);
  let al = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0, ar = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
  if (al < L * 1e-3 || ar < L * 1e-3 || al > L * 3 || ar > L * 3) al = ar = L / 3;
  return [a, add(a, mul(t0, al)), add(b, mul(t1, ar)), b];
}
function newton(c: Cubic, p: Pt, t: number) {
  const q = evalCubic(c, t), s = 1 - t;
  const d1 = add(add(mul(sub(c[1], c[0]), 3 * s * s), mul(sub(c[2], c[1]), 6 * s * t)), mul(sub(c[3], c[2]), 3 * t * t));
  const d2 = add(mul(add(sub(c[2], mul(c[1], 2)), c[0]), 6 * s), mul(add(sub(c[3], mul(c[2], 2)), c[1]), 6 * t));
  const e = sub(q, p), den = dot(d1, d1) + dot(e, d2);
  return Math.abs(den) < 1e-12 ? t : Math.max(0, Math.min(1, t - dot(e, d1) / den));
}

const CORNER = 0.32, LONG = 22;
/**
 * Turns a dense polygon back into clean curves: finds corners and straight edges,
 * puts points at the extremes, and fits as few curves as possible in between.
 */
export function refit(poly: Pt[], tol = 1): Contour {
  const p: Pt[] = [];
  for (const q of poly) if (!p.length || dist(q, p[p.length - 1]) > 0.5) p.push(q);
  while (p.length > 2 && dist(p[0], p[p.length - 1]) <= 0.5) p.pop();
  // Points in the middle of a straight side say nothing about the shape.
  for (let i = p.length - 1; i >= 0 && p.length > 3; i--) {
    const m = p.length, a = sub(p[i], p[(i - 1 + m) % m]), b = sub(p[(i + 1) % m], p[i]);
    if ((len(a) > LONG || len(b) > LONG) && Math.abs(turn(a, b)) < 0.004) p.splice(i, 1);
  }
  const n = p.length, at = (i: number) => p[((i % n) + n) % n];
  if (n < 3) return { nodes: p, closed: true };
  const edge = p.map((q, i) => sub(at(i + 1), q));
  const e = (i: number) => edge[((i % n) + n) % n];
  const long = edge.map((v) => len(v) > LONG);
  /** Direction in/out at a break; equal on both sides when the join is smooth. */
  const brk = new Map<number, { in: Pt; out: Pt }>();
  for (let i = 0; i < n; i++) {
    const a = e(i - 1), b = e(i), k = turn(a, b), la = long[(i - 1 + n) % n], lb = long[i];
    if (Math.abs(k) > CORNER) brk.set(i, { in: unit(a), out: unit(b) });
    else if (la && !lb) brk.set(i, { in: unit(a), out: unit(a) });
    else if (lb && !la) brk.set(i, { in: unit(b), out: unit(b) });
    else if (la && lb) brk.set(i, { in: unit(a), out: unit(b) });
  }
  const near = (i: number) => { for (const j of brk.keys()) if (dist(at(i), at(j)) < 8) return true; return false; };
  for (let i = 0; i < n; i++) {
    if (brk.has(i) || near(i)) continue;
    const a = e(i - 1), b = e(i);
    let t: Pt | undefined;
    if (a.x * b.x <= 0 && Math.abs(a.y) > Math.abs(a.x)) t = { x: 0, y: Math.sign(a.y + b.y) };
    else if (a.y * b.y <= 0 && Math.abs(a.x) > Math.abs(a.y)) t = { x: Math.sign(a.x + b.x), y: 0 };
    if (t && (t.x || t.y)) brk.set(i, { in: t, out: t });
  }
  if (!brk.size) { const t = unit(sub(at(1), at(-1))); brk.set(0, { in: t, out: t }); }
  const idx = [...brk.keys()].sort((a, b) => a - b), segs: Cubic[] = [];
  idx.forEach((i, k) => {
    const j = k + 1 < idx.length ? idx[k + 1] : idx[0] + n;
    const run: Pt[] = [];
    for (let q = i; q <= j; q++) run.push(at(q));
    if (run.length === 2) { const [a, b] = run; segs.push([a, a, b, b]); return; }
    segs.push(...fitCurve(run, brk.get(i)!.out, mul(brk.get(j % n)!.in, -1), tol));
  });
  return fromSegments(segs, true);
}

/** Smooths a hand-drawn line into a light, editable centre line. */
export function fitFreehand(raw: Pt[], tol: number): Contour {
  const p = raw.filter((q, i) => !i || dist(q, raw[i - 1]) > 1);
  if (p.length < 2) return { nodes: p.map((q) => ({ x: q.x, y: q.y })), closed: false };
  // Light smoothing removes hand jitter while the ends stay put.
  let s = p;
  for (let k = 0; k < 3; k++) s = s.map((q, i) => (i && i < s.length - 1 ? { x: (s[i - 1].x + 2 * q.x + s[i + 1].x) / 4, y: (s[i - 1].y + 2 * q.y + s[i + 1].y) / 4 } : q));
  // Split at sharp turns, measured over a short window.
  const cuts = [0], win = tol * 3;
  const step = (i: number, d: 1 | -1) => { let j = i; while (j + d >= 0 && j + d < s.length && dist(s[i], s[j]) < win) j += d; return s[j]; };
  let peak = -1, best = 0;
  for (let i = 1; i < s.length - 1; i++) {
    const a = Math.abs(turn(sub(s[i], step(i, -1)), sub(step(i, 1), s[i])));
    if (a > 0.95) { if (a > best) { best = a; peak = i; } }
    else if (peak > 0) { cuts.push(peak); peak = -1; best = 0; }
  }
  if (peak > 0) cuts.push(peak);
  cuts.push(s.length - 1);
  const segs: Cubic[] = [];
  for (let k = 1; k < cuts.length; k++) {
    const run = s.slice(cuts[k - 1], cuts[k] + 1);
    if (run.length < 2) continue;
    const a = run[0], b = run[run.length - 1], L = dist(a, b);
    const bow = Math.max(...run.map((q) => Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / (L || 1)));
    if (L > 0 && bow < tol) { segs.push([a, a, b, b]); continue; }
    const m = Math.min(run.length - 1, 3);
    segs.push(...fitCurve(run, unit(sub(run[m], a)), unit(sub(run[run.length - 1 - m], b)), tol));
  }
  return fromSegments(segs, false);
}
/** A hand-drawn loop: joins the ends without a bump and puts points at the top, bottom and sides, like a drawn "o". */
export function fitLoop(raw: Pt[], tol: number): Contour {
  const p = raw.filter((q, i) => !i || dist(q, raw[i - 1]) > 1), len0 = [0];
  for (let i = 1; i < p.length; i++) len0.push(len0[i - 1] + dist(p[i], p[i - 1]));
  const total = len0[p.length - 1];
  if (p.length < 8) return { ...fitFreehand(p, tol), closed: true };
  // Hands often overshoot the start: cut both ends where they come closest.
  let a = 0, b = p.length - 1, best = Infinity;
  for (let i = 0; len0[i] < total * 0.2; i++) for (let j = p.length - 1; len0[j] > total * 0.8; j--) { const d = dist(p[i], p[j]) + (len0[i] + total - len0[j]) * 0.02; if (d < best) { best = d; a = i; b = j; } }
  const cut = p.slice(a, b + 1), gap = sub(cut[0], cut[cut.length - 1]), L = len0[b] - len0[a];
  // Spread what is left of the gap over the last third, then walk the loop in even steps.
  const shut = cut.map((q, i) => { const t = Math.max(0, ((len0[a + i] - len0[a]) / L - 0.66) / 0.34), w = t * t * (3 - 2 * t); return { x: q.x + gap.x * w, y: q.y + gap.y * w }; });
  let s: Pt[] = [], left = 0;
  const step = Math.max(2, Math.min(8, L / 90));
  for (let i = 1; i < shut.length; i++) { const d = dist(shut[i - 1], shut[i]); let at = left; for (; at < d; at += step) s.push(lerp(shut[i - 1], shut[i], at / d)); left = at - d; }
  if (dist(s[0], s[s.length - 1]) < step * 0.6) s.pop();
  const n = s.length, at = (i: number) => s[((i % n) + n) % n];
  for (let k = 0; k < 6; k++) s = s.map((q, i) => ({ x: (at(i - 1).x + 2 * q.x + at(i + 1).x) / 4, y: (at(i - 1).y + 2 * q.y + at(i + 1).y) / 4 }));
  const win = Math.max(2, Math.round((tol * 3) / step)), brk = new Map<number, { in: Pt; out: Pt }>(), sharp = s.map((q, i) => Math.abs(turn(sub(q, at(i - win)), sub(at(i + win), q))));
  sharp.forEach((k, i) => { if (k > 0.95 && Array.from({ length: win * 2 + 1 }, (_, j) => sharp[(((i + j - win) % n) + n) % n]).every((v, j) => (j < win ? v < k : v <= k))) brk.set(i, { in: unit(sub(s[i], at(i - 3))), out: unit(sub(at(i + 3), s[i])) }); });
  const far = (i: number) => [...brk.keys()].every((j) => Math.min(Math.abs(i - j), n - Math.abs(i - j)) * step > L * 0.08);
  for (const [key, sign] of [['x', 1], ['y', 1], ['x', -1], ['y', -1]] as const) {
    let m = 0;
    s.forEach((q, i) => { if (q[key] * sign > s[m][key] * sign) m = i; });
    if (!far(m)) continue;
    const go = sub(at(m + 3), at(m - 3)), t = key === 'x' ? { x: 0, y: Math.sign(go.y) || 1 } : { x: Math.sign(go.x) || 1, y: 0 };
    brk.set(m, { in: t, out: t });
  }
  if (!brk.size) { const t = unit(sub(at(3), at(-3))); brk.set(0, { in: t, out: t }); }
  const idx = [...brk.keys()].sort((i, j) => i - j), segs: Cubic[] = [];
  idx.forEach((i, k) => {
    const j = k + 1 < idx.length ? idx[k + 1] : idx[0] + n, run: Pt[] = [];
    for (let q = i; q <= j; q++) run.push(at(q));
    const u = run[0], v = run[run.length - 1], d = dist(u, v), bow = Math.max(...run.map((q) => Math.abs((v.x - u.x) * (q.y - u.y) - (v.y - u.y) * (q.x - u.x)) / (d || 1)));
    if (d > 0 && bow < tol && brk.get(i)!.in !== brk.get(i)!.out && brk.get(j % n)!.in !== brk.get(j % n)!.out) segs.push([u, u, v, v]);
    else segs.push(...fitCurve(run, brk.get(i)!.out, mul(brk.get(j % n)!.in, -1), tol));
  });
  return fromSegments(segs, true);
}
/** Re-fits a contour with fewer points. */
export function simplify(c: Contour, tol: number, flat: (c: Contour) => Pt[]): Contour {
  const pts = flat(c);
  const out = c.closed ? refit(pts, tol) : fitFreehand(pts, tol);
  return { ...out, mode: c.mode, stroke: c.stroke };
}
