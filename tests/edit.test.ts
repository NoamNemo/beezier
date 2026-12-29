import { describe, expect, test } from 'vitest';
import type { Contour } from '../src/core/model/types';
import { bend, cornerAxis, cutLines, ellipse, insertNode, lineDirection, moveHandle, moveNodes, nearestSide, rectangle, removeNodes, setSide, toCorner, toSmooth, toStraight } from '../src/core/edit';
import { contoursBounds, evalCubic, flatten, polyArea, segments } from '../src/core/geometry/curve';
import { layout, previewText, visualOrder } from '../src/core/text';
import { checkFont, fixIssue } from '../src/core/check';
import { addStarter, creditsOf, newProject } from '../src/core/model/project';
import { computeOutline } from '../src/core/geometry/outline';
import { targetHeights } from '../src/core/trace/align';
import { buildFont } from '../src/core/font/export';
import { starter } from './helpers';

const line = (pts: [number, number][], closed = false): Contour => ({ nodes: pts.map(([x, y]) => ({ x, y })), closed, stroke: { width: 80, cap: 'round' } });
const area = (c: Contour) => Math.abs(polyArea(flatten(c, 4, 0.03)));

describe('points', () => {
  const o = ellipse({ x: 0, y: 0 }, { x: 400, y: 400 });
  test('a circle is round', () => expect(area(o)).toBeCloseTo(Math.PI * 200 * 200, -3));
  test('adding a point keeps the shape', () => { const k = insertNode(o, 1, 0.4); expect(k.nodes.length).toBe(5); expect(Math.abs(area(k) / area(o) - 1)).toBeLessThan(1e-4); });
  test('removing a point keeps roughly the shape', () => { const [k] = removeNodes([insertNode(o, 1, 0.5)], ['0:2']); expect(k.nodes.length).toBe(4); expect(Math.abs(area(k) / area(o) - 1)).toBeLessThan(0.05); });
  test('a shape that loses too many points goes away', () => expect(removeNodes([rectangle({ x: 0, y: 0 }, { x: 9, y: 9 })], ['0:0', '0:1'])).toEqual([]));
  test('moving points takes their handles along', () => { const [k] = moveNodes([o], ['0:0'], { x: 10, y: 5 }); expect(k.nodes[0].out!.x - o.nodes[0].out!.x).toBe(10); expect(k.nodes[1]).toBe(o.nodes[1]); });
  test('smooth points keep both handles in line', () => { const [k] = moveHandle([o], 0, 0, 'out', { x: 500, y: 300 }), n = k.nodes[0]; expect((n.x - n.in!.x) * (n.out!.y - n.y) - (n.y - n.in!.y) * (n.out!.x - n.x)).toBeCloseTo(0, 3); });
  test('a corner keeps the curves and lets each handle move by itself', () => {
    const [k] = toCorner([o], 0, 0), n = k.nodes[0]; expect(n.in).toEqual(o.nodes[0].in); expect(n.out).toEqual(o.nodes[0].out); expect(n.smooth).toBeUndefined(); expect(area(k)).toBe(area(o));
    const m = moveHandle([k], 0, 0, 'out', { x: 500, y: 300 })[0].nodes[0]; expect(m.in).toEqual(n.in); expect(m.out).toEqual({ x: 500, y: 300 });
  });
  test('while drawing, a corner keeps the curve before the point and starts the next side anew', () => {
    const k: Contour = { ...line([[0, 0], [100, 200]]), nodes: [{ x: 0, y: 0 }, { x: 100, y: 200, in: { x: 40, y: 200 }, out: { x: 160, y: 200 }, smooth: true }] }, n = toCorner([k], 0, 1, true)[0].nodes[1];
    expect(n).toEqual({ x: 100, y: 200, in: { x: 40, y: 200 } });
    // And back: the next side goes on in the direction of the curve.
    expect(toSmooth([{ ...k, nodes: [k.nodes[0], n] }], 0, 1, true)[0].nodes[1].out).toEqual({ x: 160, y: 200 });
  });
  test('a corner between straight sides gets handles without changing the shape', () => { const r = rectangle({ x: 0, y: 0 }, { x: 90, y: 90 }), [k] = toCorner([r], 0, 1); expect(k.nodes[1].in).toEqual({ x: 60, y: 0 }); expect(k.nodes[1].out).toEqual({ x: 90, y: 30 }); expect(area(k)).toBeCloseTo(area(r), 6); });
  test('one side of a corner can be straight', () => { const c = toCorner([o], 0, 0), a = setSide(c, 0, 0, 'out', false)[0].nodes[0], b = setSide([{ ...o, nodes: [a, ...o.nodes.slice(1)] }], 0, 0, 'out', true)[0].nodes[0]; expect(a.out).toBeUndefined(); expect(a.in).toEqual(o.nodes[0].in); expect(b.out).toBeDefined(); expect(b.in).toEqual(a.in); });
  test('a curve on one side leads the other side', () => { const c = setSide([o], 0, 0, 'out', false), n = toSmooth(c, 0, 0)[0].nodes[0]; expect(n.in!.x).toBeCloseTo(o.nodes[0].in!.x, 6); expect(n.out!.x).toBeCloseTo(n.x, 6); expect(n.out!.y).toBeGreaterThan(n.y); });
  test('straight and smooth can be switched', () => { const c = toStraight([o], 0, 0), s = toSmooth(c, 0, 0); expect(c[0].nodes[0].out).toBeUndefined(); expect(s[0].nodes[0].out).toBeDefined(); expect(s[0].nodes[0].smooth).toBe(true); });
  test('bending moves the touched spot with the finger', () => {
    const k = line([[0, 0], [300, 0]]), b = bend(k, 0, 0.5, { x: 0, y: 60 }), p = evalCubic(segments(b)[0], 0.5);
    expect(p.y).toBeCloseTo(60, 5); expect(b.nodes[0].x).toBe(0);
  });
  test('the nearest side is found', () => { const n = nearestSide([rectangle({ x: 0, y: 0 }, { x: 100, y: 100 })], { x: 50, y: -10 })!; expect(n.seg).toBe(0); expect(n.d).toBeCloseTo(10); });
  test('cutting an open line gives two, a closed line opens', () => {
    expect(cutLines([line([[0, 0], [300, 0]])], { x: 100, y: -50 }, { x: 100, y: 50 }).length).toBe(2);
    expect(cutLines([line([[0, 0], [300, 0]])], { x: 100, y: 20 }, { x: 100, y: 50 }).length).toBe(1);
    const ring = cutLines([{ ...o, stroke: { width: 40, cap: 'round' } }], { x: 200, y: -50 }, { x: 200, y: 450 });
    expect(ring.length).toBe(2); expect(ring.every((k) => !k.closed)).toBe(true);
  });
  test('thickness bar stands across the line, roundness handle inside the corner', () => {
    const k = line([[0, 300], [0, 0], [300, 0]]), a = cornerAxis(k, 1)!;
    expect(a.dir.x).toBeCloseTo(Math.SQRT1_2); expect(a.dir.y).toBeCloseTo(Math.SQRT1_2); expect(cornerAxis(k, 0)).toBeNull();
    expect(lineDirection(k, 0)).toEqual({ x: 0, y: -1 });
  });
});
describe('mixed text direction', () => {
  const show = (t: string) => visualOrder(t).map((g) => g.char).join('');
  test('Hebrew runs right to left', () => expect(show('שלום')).toBe('םולש'));
  test('brackets are mirrored', () => expect(show('(אב)')).toBe('(בא)'));
  test('English line with a Hebrew word', () => expect(show('Hi שלום ok')).toBe('Hi םולש ok'));
  test('numbers keep their order in Hebrew', () => expect(show('בן 25 היום')).toBe('םויה 25 ןב'));
  test('Hebrew line with an English word', () => expect(show('אני Bob כאן')).toBe('ןאכ Bob ינא'));
  test('lines break between words and kerning is applied', () => {
    const l = layout('AV AV AV', 260, () => 50, (a, b) => (a + b === 'AV' ? -10 : 0));
    expect(l.length).toBe(2); expect(l[0].glyphs[1].x).toBe(40); expect(l[1].glyphs[0].i).toBe(6);
  });
});
describe('preview words', () => {
  const all = () => true;
  test('the first line that has the letter', () => { const own = 'Beezier\n  makes fonts \nHoney'; expect(previewText('i', own, all)).toBe('Beezier'); expect(previewText('m', own, all)).toBe('makes fonts'); expect(previewText('e', own, all)).toBe('Beezier'); });
  test('automatic for letters that are in none of them', () => { expect(previewText('q', 'Beezier', all)).toBe('nqnoqo'); expect(previewText('Q', undefined, all)).toBe('HQHOQO'); expect(previewText('ש', '', all)).toBe('חשחסשס'); expect(previewText('q', undefined, () => false)).toBe('qq'); });
});
describe('font check', () => {
  const made = () => {
    const p = addStarter(newProject('T'), starter('line'), [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz']);
    for (const g of Object.values(p.glyphs)) p.glyphs[g.char] = { ...g, from: undefined };
    return p;
  };
  const run = (p: ReturnType<typeof made>) => checkFont(p, (c) => computeOutline(p, c));
  test('finds empty characters', () => { const m = run(made()).find((i) => i.id === 'missing')!; expect(m.chars).toContain('7'); expect(m.chars).not.toContain('A'); });
  test('finds and repairs letters off the line', () => {
    const p = made();
    p.glyphs.n = { ...p.glyphs.n, contours: p.glyphs.n.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, y: n.y + 60, in: n.in && { x: n.in.x, y: n.in.y + 60 }, out: n.out && { x: n.out.x, y: n.out.y + 60 } })) })) };
    expect(run(p).find((i) => i.id === 'lines')!.chars).toContain('n');
    const q = fixIssue(p, 'lines', (c) => computeOutline(p, c)), b = contoursBounds(q.glyphs.n.contours)!, t = targetHeights('n', q.metrics)!;
    expect(b.y0).toBeCloseTo(t[0], 0); expect(b.y1).toBeCloseTo(t[1], 0); expect(run(q).find((i) => i.id === 'lines')?.chars ?? []).not.toContain('n');
  });
  test('finds and evens out a thick letter', () => {
    const p = made(); p.glyphs.o = { ...p.glyphs.o, contours: p.glyphs.o.contours.map((c) => ({ ...c, stroke: { width: 130, cap: 'round' } })) };
    expect(run(p).find((i) => i.id === 'thickness')!.chars).toEqual(['o']);
    const q = fixIssue(p, 'thickness', (c) => computeOutline(p, c));
    expect(run(q).find((i) => i.id === 'thickness')).toBeUndefined();
  });
  test('finds and removes specks', () => {
    const p = made(); p.glyphs.L = { ...p.glyphs.L, contours: [...p.glyphs.L.contours, rectangle({ x: 500, y: 500 }, { x: 510, y: 510 })] };
    expect(run(p).find((i) => i.id === 'specks')!.chars).toEqual(['L']);
    expect(fixIssue(p, 'specks', (c) => computeOutline(p, c)).glyphs.L.contours.length).toBe(p.glyphs.L.contours.length - 1);
  });
});
describe('credits', () => {
  test('follow the letters that are really used', () => {
    const p = addStarter(newProject('T'), starter('rubik'), ['A', 'B']);
    expect(creditsOf(p).map((s) => s.name)).toEqual(['Rubik']);
    p.meta.license = 'personal';
    const text = () => { const d = buildFont(p, 'otf').data; return new TextDecoder('utf-16be').decode(d) + new TextDecoder('utf-16be').decode(d.slice(1)); };
    expect(text()).toContain('SIL Open Font License');
    for (const c of 'AB') p.glyphs[c] = { char: c, contours: [rectangle({ x: 0, y: 0 }, { x: 300, y: 700 })] };
    expect(creditsOf(p)).toEqual([]);
    expect(text()).toContain('personal use'); expect(text()).not.toContain('Rubik');
  });
});
