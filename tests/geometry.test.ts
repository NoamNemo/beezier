import { describe, expect, test } from 'vitest';
import type { Contour, Node, Pt } from '../src/core/model/types';
import { contoursBounds, flatten, polyArea } from '../src/core/geometry/curve';
import { shape, ShapeOptions, computeOutline } from '../src/core/geometry/outline';
import { parseProject, isDrawn, creditsOf } from '../src/core/model/project';
import { fitFreehand, fitLoop } from '../src/core/geometry/fit';
import { mergeOverlaps } from '../src/core/geometry/boolean';
import { makeKerner } from '../src/core/geometry/kerning';
import { overlap } from './raster';
import { full, IDS } from './helpers';

const base: ShapeOptions = { weight: 0, round: 0, roundOuter: true, roundInner: true, keepHeight: false };
const poly = (pts: [number, number][], more: Partial<Contour> = {}): Contour => ({ nodes: pts.map(([x, y]) => ({ x, y })), closed: true, ...more });
const square = (x: number, y: number, s: number) => poly([[x, y], [x + s, y], [x + s, y + s], [x, y + s]]);
const area = (cs: Contour[]) => cs.reduce((a, c) => a + polyArea(flatten(c, 6, 0.03)), 0);
const line = (nodes: Node[], width = 80, cap: 'round' | 'flat' | 'butt' = 'butt'): Contour => ({ nodes, closed: false, stroke: { width, cap } });
const size = (cs: Contour[]) => { const b = contoursBounds(cs)!; return [b.x1 - b.x0, b.y1 - b.y0]; };

describe('weight', () => {
  test('a square grows by the weight sideways and slightly less upwards', () => {
    const [w, h] = size(shape([square(0, 0, 400)], { ...base, weight: 60 }).contours);
    expect(w).toBeCloseTo(460, 0); expect(h).toBeCloseTo(454, 0);
  });
  test('a ring gets thicker on both sides and keeps its hole', () => {
    const r = shape([square(0, 0, 500), square(150, 150, 200)], { ...base, weight: 40 }).contours;
    expect(r.length).toBe(2);
    const hole = r.find((c) => polyArea(flatten(c)) < 0)!;
    expect(size([hole])[0]).toBeCloseTo(160, 0);
  });
  test('heavy weight never closes a small hole, and says so', () => {
    const r = shape([square(0, 0, 300), square(130, 130, 40)], { ...base, weight: 120 });
    expect(r.contours.length).toBe(2); expect(r.warnings).toContain('weight-limited');
  });
  test('light weight never makes a thin stroke vanish', () => {
    const r = shape([poly([[0, 0], [40, 0], [40, 700], [0, 700]])], { ...base, weight: -100 });
    expect(r.contours.length).toBe(1); expect(r.warnings).toContain('weight-limited');
  });
  test('letter heights stay on the guide lines', () => {
    const p = full('heebo'), h = (c: string) => { const b = computeOutline(p, c).bounds!; return [b.y0, b.y1]; };
    const before = [...'Hxbpל'].map(h);
    p.style.weight = 60;
    [...'Hxbpל'].map(h).forEach((v, i) => { expect(v[0]).toBeCloseTo(before[i][0], 0); expect(v[1]).toBeCloseTo(before[i][1], 0); });
  });
});
describe('rounding', () => {
  test('radius of a square corner', () => {
    const cut = area([square(0, 0, 400)]) - area(shape([square(0, 0, 400)], { ...base, round: 50 }).contours);
    expect(cut).toBeGreaterThan((4 - Math.PI) * 2500 * 0.97); expect(cut).toBeLessThan((4 - Math.PI) * 2500 * 1.03);
  });
  test('only the corner that was picked is rounded', () => {
    const c = square(0, 0, 400); c.nodes[2].r = 100;
    const r = shape([c], base).contours, cut = 160000 - area(r);
    expect(cut).toBeCloseTo((1 - Math.PI / 4) * 10000, -2);
  });
  test('a shape with a single corner keeps its form', () => {
    const drop: Contour = { closed: true, nodes: [{ x: 0, y: 500 }, { x: -200, y: 100, in: { x: -200, y: 250 }, out: { x: -200, y: -110 }, smooth: true }, { x: 200, y: 100, in: { x: 200, y: -110 }, out: { x: 200, y: 250 }, smooth: true }] };
    const a = area(shape([drop], base).contours), b = area(shape([drop], { ...base, round: 12 }).contours);
    expect(b / a).toBeGreaterThan(0.98); expect(b / a).toBeLessThanOrEqual(1.001);
  });
  test.each(IDS)('light rounding changes no letter of %s by much', (id) => {
    const p = full(id), q = full(id);
    q.style.round = 8;
    for (const c of p.order) if (p.glyphs[c].contours.length) {
      const a = area(computeOutline(p, c).contours), b = area(computeOutline(q, c).contours);
      expect(Math.abs(b / a - 1), `${id} ${c}`).toBeLessThan(0.12);
    }
  });
});
describe('line tool', () => {
  const vertical = (w0?: number, w1?: number): Node[] => [{ x: 100, y: 0, w: w0 }, { x: 100, y: 600, w: w1 }];
  test('an even line has its own thickness', () => { const [w, h] = size(shape([line(vertical())], base).contours); expect(w).toBeCloseTo(80, 0); expect(h).toBeCloseTo(600, 0); });
  test('thickness is set point by point', () => {
    const c = shape([line(vertical(40, 160))], base).contours, at = (y: number) => { const pts = flatten(c[0], 6, 0.05), near = pts.filter((p: Pt) => Math.abs(p.y - y) < 4).map((p) => p.x); return Math.max(...near) - Math.min(...near); };
    expect(at(0)).toBeCloseTo(40, -1); expect(at(600)).toBeCloseTo(160, -1);
    expect(area(c)).toBeCloseTo(600 * 100, -3);
  });
  test('line corners can be rounded one by one', () => {
    const bend = (r?: number) => shape([line([{ x: 0, y: 600 }, { x: 0, y: 0, r }, { x: 500, y: 0 }])], base).contours, sharp = area(bend(0)), round = area(bend(150));
    expect(sharp).toBeCloseTo(80 * (600 + 500) , -3); expect(round).toBeLessThan(sharp - 500);
  });
  /** Small kinks: too weak for a corner, too strong for a smooth curve. */
  const dents = (cs: Contour[]) => cs.flatMap((c) => { const p = flatten(c, 3, 0.02), n = p.length; return p.filter((v, i) => { const a = p[(i - 1 + n) % n], b = p[(i + 1) % n], k = Math.abs(Math.atan2((v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x), (v.x - a.x) * (b.x - v.x) + (v.y - a.y) * (b.y - v.y))); return k > 0.14 && k < 0.5; }); });
  const letterE = (cap: 'round' | 'flat' | 'butt') => line([{ x: 100, y: 250, w: 40 }, { x: 455, y: 250, w: 62, r: 60 }, { x: 280, y: 458, w: 84, in: { x: 370, y: 458 }, out: { x: 150, y: 458 }, smooth: true }, { x: 80, y: 250, w: 128, in: { x: 80, y: 380 }, out: { x: 80, y: 120 }, smooth: true }, { x: 280, y: 42, w: 88, in: { x: 160, y: 42 }, out: { x: 400, y: 42 }, smooth: true }, { x: 440, y: 120, w: 34 }], 80, cap);
  test.each(['round', 'flat', 'butt'] as const)('an "e" with changing thickness has no nicks (%s ends)', (cap) => {
    for (const weight of [0, 40, -25]) expect(dents(shape([letterE(cap)], { ...base, weight }).contours), `weight ${weight}`).toEqual([]);
  });
  test('tapered straight strokes keep straight sides and a sharp corner', () => {
    const c = shape([line([{ x: 0, y: 700, w: 110 }, { x: 250, y: 0, w: 60 }, { x: 500, y: 700, w: 30 }])], base).contours;
    expect(c.length).toBe(1); expect(c[0].nodes.length).toBe(6); expect(c[0].nodes.every((n) => !n.in && !n.out)).toBe(true);
  });
  test('a rounded line corner is rounded on the inside too', () => {
    const c = shape([line([{ x: 100, y: 700 }, { x: 100, y: 50, r: 160 }, { x: 600, y: 50 }])], base).contours[0], near = (p: Pt) => Math.min(...flatten(c, 3, 0.02).map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
    expect(near({ x: 60, y: 10 })).toBeCloseTo(160 * (Math.SQRT2 - 1), -1); expect(near({ x: 140, y: 90 })).toBeCloseTo(80 * (Math.SQRT2 - 1), -1);
  });
  test('lines and shapes join into one outline', () => expect(shape([line(vertical()), square(80, 200, 200)], base).contours.length).toBe(1));
});
describe('overlapping parts', () => {
  test('merge into one clean outline', () => {
    const r = mergeOverlaps([poly([[0, 0], [100, 0], [100, 700], [0, 700]]), poly([[0, 300], [400, 300], [400, 400], [0, 400]])]);
    expect(r.length).toBe(1); expect(area(r)).toBeCloseTo(100 * 700 + 300 * 100, 0);
  });
  test('holes and separate parts are left alone', () => { const ring: Contour[] = [square(0, 0, 500), { ...square(150, 150, 200), mode: 'hole' }], two = [square(0, 0, 100), square(300, 0, 100)]; expect(mergeOverlaps(ring)).toBe(ring); expect(mergeOverlaps(two)).toBe(two); });
});
describe('letters', () => {
  test('accented letters follow their base letter', () => {
    const p = full('heebo'), before = computeOutline(p, 'é');
    p.glyphs.e = { ...p.glyphs.e, contours: [square(50, 0, 480)] };
    const after = computeOutline(p, 'é');
    expect(overlap(before.contours, after.contours)).toBeLessThan(0.8);
    expect(after.advance).toBe(computeOutline(p, 'e').advance);
    expect(after.bounds!.y1).toBeCloseTo(before.bounds!.y1, 0);
  });
  test('accents sit above capitals', () => {
    const p = full('heebo');
    expect(computeOutline(p, 'É').bounds!.y1 - computeOutline(p, 'E').bounds!.y1).toBeCloseTo(computeOutline(p, 'é').bounds!.y1 - p.metrics.xh, -1);
  });
  test('í loses its dot, į keeps it', () => {
    const p = full('heebo');
    expect(computeOutline(p, 'í').contours.length).toBe(2); expect(computeOutline(p, 'į').contours.length).toBe(2);
  });
  test('the spacing slider moves letters that have their own spacing', () => {
    const p = full('heebo'), a = computeOutline(p, 'n').advance;
    p.style.spacing += 20;
    expect(computeOutline(p, 'n').advance).toBe(a + 40);
  });
  test('kerning closes AV and leaves nn and punctuation alone', () => {
    for (const id of ['heebo', 'line', 'frank']) {
      const p = full(id), k = makeKerner(p, (c) => computeOutline(p, c));
      expect(k.get('A', 'V')).toBeLessThan(-20); expect(k.get('T', 'o')).toBeLessThan(-20); expect(k.get('n', 'n')).toBe(0); expect(k.get('H', 'H')).toBe(0); expect(k.get('n', ',')).toBe(0);
      expect(k.get('À', 'V')).toBe(k.get('A', 'V'));
    }
  });
  test('every starter fills the whole character set', () => {
    for (const id of IDS) { const p = full(id); expect(p.order.filter((c) => !isDrawn(p, c))).toEqual([]); expect(creditsOf(p)[0].copyright).toContain('Copyright'); }
  });
});
describe('drawing and files', () => {
  test('a shaky line becomes a few clean points', () => {
    const raw = Array.from({ length: 120 }, (_, i) => ({ x: i * 5, y: 200 * Math.sin(i / 38) + (i % 2 ? 1.5 : -1.5) }));
    const c = fitFreehand(raw, 6);
    expect(c.nodes.length).toBeLessThan(7);
  });
  test('a saved project opens unchanged', () => {
    const p = full('line', 'My "font"'); p.kerning.AV = -40; p.glyphs.A.weight = 12;
    const q = parseProject(JSON.stringify(p));
    expect({ ...q, updated: 0 }).toEqual({ ...p, updated: 0 });
  });
  test('damaged files are refused or repaired', () => {
    expect(() => parseProject('hello')).toThrow(/not a Beezier project/);
    expect(() => parseProject('{"format":9}')).toThrow();
    const p: any = JSON.parse(JSON.stringify(full('heebo', 'X')));
    p.glyphs.A.contours[0].nodes[0].x = 'boom'; p.metrics.cap = null; p.glyphs.B.image = { src: 'https://example.com/x.png' };
    const q = parseProject(JSON.stringify(p));
    expect(q.metrics.cap).toBeGreaterThan(0); expect(q.glyphs.B.image).toBeUndefined(); expect(() => computeOutline(q, 'A')).not.toThrow();
  });
});

describe('hand-drawn loops', () => {
  const wobble = (i: number) => Math.sin(i * 2.1) * 3;
  /** A wobbly circle that starts anywhere, misses its own start by `gap` and may overshoot it. */
  const loop = (from: number, turns: number, gap: number) => Array.from({ length: 80 }, (_, i) => { const t = i / 79, a = from + t * turns * Math.PI * 2; return { x: 300 + Math.cos(a) * 200 + wobble(i) + gap * t, y: 250 + Math.sin(a) * 200 + wobble(i + 9) - gap * t }; });
  test.each([[0.3, 1, 0], [2, 1, 22], [4.4, 1.06, 12], [5.5, 0.97, -15]])('closes without a bump (start %d, %d turns, gap %d)', (from, turns, gap) => {
    const c = fitLoop(loop(from, turns, gap), 9), pts = flatten(c, 6, 0.05), n = pts.length;
    expect(c.closed).toBe(true);
    expect(c.nodes.length).toBeLessThanOrEqual(9);
    expect(c.nodes.every((q) => q.smooth)).toBe(true);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], d = pts[(i + 2) % n]; expect(Math.abs(Math.atan2((b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x), (b.x - a.x) * (d.x - b.x) + (b.y - a.y) * (d.y - b.y)))).toBeLessThan(0.3); }
    for (const q of pts) expect(Math.abs(Math.hypot(q.x - 300 - gap / 2, q.y - 250 + gap / 2) - 200)).toBeLessThan(26);
  });
  test('keeps the corners of a hand-drawn triangle', () => {
    const v = [{ x: 0, y: 0 }, { x: 500, y: 20 }, { x: 240, y: 480 }, { x: 8, y: 6 }], raw = v.slice(1).flatMap((q, k) => Array.from({ length: 30 }, (_, i) => ({ x: v[k].x + ((q.x - v[k].x) * i) / 30 + wobble(i) / 2, y: v[k].y + ((q.y - v[k].y) * i) / 30 + wobble(i + 4) / 2 })));
    const c = fitLoop(raw, 8);
    expect(c.nodes.length).toBeLessThanOrEqual(5);
    expect(c.nodes.filter((q) => !q.smooth).length).toBe(3);
  });
});
