import { describe, expect, test } from 'vitest';
import type { Contour, Node } from '../src/core/model/types';
import { dist, evalCubic, flatten, polyArea, segments, tangent, turn } from '../src/core/geometry/curve';
import { shape, ShapeOptions } from '../src/core/geometry/outline';

const base: ShapeOptions = { weight: 0, round: 0, roundOuter: true, roundInner: true, keepHeight: false };
type P = [number, number];
/** A line from its points and handles: start, then handle, handle, point. */
const line = (start: P, segs: [P, P, P][], w: number, r?: number, cap: 'round' | 'flat' = 'round'): Contour => {
  const at = ([x, y]: P) => ({ x, y }), nodes: Node[] = [{ ...at(start), w, r }];
  for (const [a, b, p] of segs) { nodes[nodes.length - 1].out = at(a); nodes.push({ ...at(p), in: at(b), w, r }); }
  return { nodes, closed: false, stroke: { width: w, cap } };
};
// Letters of the kind people draw with the line tool: slanted, with tight turns.
const LETTERS: Record<string, (r?: number) => Contour> = {
  e: (r) => line([72, 172], [[[230, 196], [396, 262], [396, 403]], [[396, 430], [396, 450], [391, 467]], [[384, 474], [378, 472], [371, 472]], [[190, 472], [70, 280], [70, 114]], [[70, 85], [74, 66], [84, 45]], [[110, 32], [140, 28], [170, 28]], [[262, 28], [350, 72], [421, 130]]], 76, r),
  B: (r) => line([97, 42], [[[84, 80], [71, 127], [71, 184]], [[71, 420], [200, 640], [388, 640]], [[410, 640], [425, 638], [441, 633]], [[420, 540], [280, 400], [92, 312]], [[250, 370], [330, 416], [388, 416]], [[410, 416], [430, 408], [448, 398]], [[448, 300], [280, 95], [97, 42]]], 76, r),
  // Smooth points with very short handles turn almost on the spot.
  bend: (r) => line([60, 40], [[[120, 300], [255, 600], [260, 604]], [[264, 607], [270, 596], [270, 590]], [[270, 400], [300, 200], [420, 40]]], 76, r),
};
const variants = Object.keys(LETTERS).flatMap((k) => ([undefined, 0, 20, 45, 80] as const).flatMap((r) => [0, 24, -24].map((weight) => ({ k, r, weight }))));
const near = (q: { x: number; y: number }, c: Contour) => Math.min(...segments(c).flatMap((s) => Array.from({ length: 41 }, (_, i) => dist(evalCubic(s, i / 40), q))));

describe('line tool, the letters people draw', () => {
  test.each(variants)('$k with rounding $r and weight $weight is one clean shape', ({ k, r, weight }) => {
    const out = shape([LETTERS[k](r)], { ...base, weight }).contours, outer = out.filter((c) => polyArea(flatten(c)) > 0);
    expect(outer.length).toBe(1);
    expect(out.length).toBe({ e: 2, B: 3, bend: 1 }[k]);
    for (const c of out) for (const s of segments(c)) expect(dist(s[0], s[3])).toBeGreaterThan(0.2);
    // Turning back on the spot would be a slit cut into the letter.
    for (const c of out) { const g = segments(c); g.forEach((s, i) => expect(Math.abs(turn(tangent(g[(i - 1 + g.length) % g.length], true), tangent(s)))).toBeLessThan(2.95)); }
  });
  /** Spots along the whole outline, not only at its points. */
  const along = (c: Contour) => { const p = flatten(c, 2, 0.02); return p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.ceil(dist(a, b) / 3); return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })); }); };
  test('a tight bend is round, without flat corners', () => {
    for (const k of [1, 2, 4]) {
      const c = line([60, 40], [[[120, 300], [260 - 5 * k, 600 - 4 * k], [260, 600]], [[260 + 4 * k, 600 + 3 * k], [270, 590 + 2 * k], [270, 590]], [[270, 400], [300, 200], [420, 40]]], 76);
      const top = along(shape([c], base).contours[0]).filter((q) => q.y > 612);
      expect(top.length).toBeGreaterThan(20);
      for (const q of top) expect(Math.abs(near(q, c) - 38)).toBeLessThan(1.2);
    }
  });
  test('round ends are half circles', () => {
    for (const k of ['e', 'bend']) {
      const c = LETTERS[k](), end = c.nodes[c.nodes.length - 1], g = segments(c), t = tangent(g[g.length - 1], true);
      const cap = shape([c], base).contours.flatMap(along).filter((q) => (q.x - end.x) * t.x + (q.y - end.y) * t.y > 1 && dist(q, end) < 80);
      expect(cap.length).toBeGreaterThan(20);
      for (const q of cap) expect(Math.abs(dist(q, end) - 38)).toBeLessThan(1.2);
    }
  });
  test('corners never leave slits or loose pieces, whatever their angle', () => {
    let seed = 7; const rnd = (a: number, b: number) => { seed = (seed * 16807) % 2147483647; return a + ((b - a) * seed) / 2147483647; };
    const bad: string[] = [];
    for (let i = 0; i < 400; i++) {
      // Two or three gentle curves that meet in corners, well apart from each other.
      const a = rnd(0, 6.28), k = rnd(0.03, 2) * (rnd(0, 1) < 0.5 ? -1 : 1), r = rnd(0, 1) < 0.5 ? undefined : rnd(0, 60), dir = (v: number, l: number): P => [Math.cos(v) * l, Math.sin(v) * l], plus = (p: P, q: P): P => [p[0] + q[0], p[1] + q[1]];
      const p0: P = [rnd(0, 99), rnd(0, 99)], h = rnd(-0.2, 0.2), p1 = plus(p0, dir(a, 300)), p2 = plus(p1, dir(a + k, 300)), g: [P, P, P][] = [[plus(p0, dir(a + h, 100)), plus(p1, dir(a - h, -100)), p1], [plus(p1, dir(a + k + h, 100)), plus(p2, dir(a + k - h, -100)), p2]];
      const c = line(p0, g, rnd(40, 90), r), out = shape([c], base).contours, turns = out.flatMap((o) => { const s = segments(o); return s.map((x, j) => Math.abs(turn(tangent(s[(j - 1 + s.length) % s.length], true), tangent(x)))); });
      if (out.length !== 1 || Math.max(...turns) > 2.95) bad.push(`${i}: ${out.length} shapes, turn ${Math.max(...turns).toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
});
