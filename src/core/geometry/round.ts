import type { Contour, Pt } from '../model/types';
import { add, Cubic, dist, evalCubic, fromSegments, isLine, mul, segments, split, tangent, turn } from './curve';

const CORNER = 0.35;
function arcLen(s: Cubic) {
  if (isLine(s)) return dist(s[0], s[3]);
  let l = 0, p: Pt = s[0];
  for (let i = 1; i <= 24; i++) { const q = evalCubic(s, i / 24); l += dist(p, q); p = q; }
  return l;
}
function tAt(s: Cubic, want: number) {
  if (isLine(s)) {
    // Handles may sit unevenly on a line, so search on the evaluated point.
    let a = 0, b = 1;
    for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (dist(s[0], evalCubic(s, m)) < want) a = m; else b = m; }
    return a;
  }
  let l = 0, p: Pt = s[0];
  for (let i = 1; i <= 96; i++) {
    const q = evalCubic(s, i / 96), d = dist(p, q);
    if (l + d >= want) return (i - 1 + (want - l) / (d || 1)) / 96;
    l += d; p = q;
  }
  return 1;
}
const flip = (s: Cubic): Cubic => [s[3], s[2], s[1], s[0]];
/** Removes `want` units of path from the start of a run of segments. */
function trimStart(run: Cubic[], want: number): Cubic[] {
  const out = run.slice();
  while (out.length > 1) { const l = arcLen(out[0]); if (l > want) break; want -= l; out.shift(); }
  if (want > 0.01) out[0] = split(out[0], Math.min(0.98, tAt(out[0], want)))[1];
  return out;
}
/**
 * Rounds the corners of a clean outline (ink on the left). `radius` is asked per corner with its
 * turn: positive = outer corner, negative = inner. The radius shrinks where there is no room.
 */
export function roundCorners(c: Contour, radius: (p: Pt, turn: number) => number): Contour {
  if (!c.closed || c.nodes.length < 2) return c;
  const segs = segments(c).filter((s) => dist(s[0], s[3]) > 0.01 || !isLine(s)), n = segs.length;
  if (n < 2) return c;
  const ang = segs.map((s, i) => turn(tangent(segs[(i - 1 + n) % n], true), tangent(s)));
  const rad = ang.map((a, i) => (Math.abs(a) > CORNER ? radius(segs[i][0], a) : 0));
  const at = rad.flatMap((r, i) => (r > 0.5 ? [i] : [])), stops = ang.flatMap((a, i) => (Math.abs(a) > CORNER ? [i] : []));
  if (!at.length) return c;
  // Runs between neighbouring corners; smooth points inside a run may be passed.
  const m = stops.length, runs = stops.map((s, k) => { const e = k + 1 < m ? stops[k + 1] : stops[0] + n, r: Cubic[] = []; for (let i = s; i < e; i++) r.push(segs[i % n]); return r; });
  const L = runs.map((r) => r.reduce((l, s) => l + arcLen(s), 0));
  const want = stops.map((i) => (rad[i] > 0.5 ? rad[i] * Math.min(8, Math.tan(Math.min(3, Math.abs(ang[i])) / 2)) : 0));
  /** Two corners share a side in proportion to what they need. */
  const room = (run: number, mine: number, other: number) => { const l = L[run] * 0.995; return m === 1 ? Math.min(mine, l * 0.45) : mine + other <= l ? mine : (l * mine) / (mine + other); };
  const trim = want.map((w, k) => (w ? Math.min(room(k, w, want[(k + 1) % m]), room((k - 1 + m) % m, w, want[(k - 1 + m) % m])) : 0));
  const cut = runs.map((r, k) => {
    let q = trim[k] > 0.05 ? trimStart(r, trim[k]) : r;
    const e = trim[(k + 1) % m];
    if (e > 0.05) q = trimStart(q.map(flip).reverse(), e).map(flip).reverse();
    return q;
  });
  const out: Cubic[] = [];
  cut.forEach((r, k) => {
    if (trim[k] > 0.05) {
      const prev = cut[(k - 1 + m) % m], p = prev[prev.length - 1], s = r[0], t0 = tangent(p, true), t1 = tangent(s), a = Math.abs(turn(t0, t1)), chord = dist(p[3], s[0]);
      // Wide turns are drawn as two arcs; one Bézier cannot hold a round shape past about 100 degrees.
      const h = (x: number, y: number) => Math.min(y, ((4 / 3) * Math.tan(x / 4) * y) / (2 * Math.sin(Math.max(0.05, x) / 2)));
      if (a > 1.75) {
        const u = { x: (p[3].x + s[0].x) / 2, y: (p[3].y + s[0].y) / 2 }, dir = turn(t0, t1) > 0 ? 1 : -1, d = { x: (s[0].x - p[3].x) / chord, y: (s[0].y - p[3].y) / chord };
        const sag = (chord / 2) * Math.tan(a / 4), top = { x: u.x + d.y * sag * dir, y: u.y - d.x * sag * dir }, hh = h(a / 2, dist(p[3], top));
        out.push([p[3], add(p[3], mul(t0, hh)), add(top, mul(d, -hh)), top], [top, add(top, mul(d, hh)), add(s[0], mul(t1, -hh)), s[0]]);
      } else { const hh = h(a, chord); out.push([p[3], add(p[3], mul(t0, hh)), add(s[0], mul(t1, -hh)), s[0]]); }
    }
    for (const s of r) if (dist(s[0], s[3]) > 0.3) out.push(s); else if (out.length) out[out.length - 1][3] = s[3];
  });
  return fromSegments(out, true);
}
