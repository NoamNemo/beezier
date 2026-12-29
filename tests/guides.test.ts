import { describe, expect, test } from 'vitest';
import type { Guide, Project } from '../src/core/model/types';
import { addGuide, guideAt, guideDist, guidesOn, guideX, heightsOf, rangeOf, removeGuide, setGuide, snapPoint, SnapOptions } from '../src/core/guides';
import { newProject, parseProject } from '../src/core/model/project';

const level = (at: number, more: Partial<Guide> = {}): Guide => ({ id: `l${at}`, name: '', kind: 'level', at, ...more }), upright = (at: number, slant?: number): Guide => ({ id: `u${at}`, name: '', kind: 'upright', at, ...(slant ? { slant } : {}) });
const p = newProject('Test'), snap = (x: number, y: number, o: Partial<SnapOptions> = {}) => snapPoint({ x, y }, { near: 10, half: 0, butt: false, heights: heightsOf(p.metrics, false), guides: [], points: [], ...o });

describe('own guide lines', () => {
  test('add, change, remove', () => {
    const a = addGuide(p, 'level', 250), b = addGuide(a.p, 'level', 250), c = addGuide(b.p, 'upright', 250);
    expect(c.p.guides!.map((g) => g.name)).toEqual(['Guide 1', 'Guide 2', 'Guide 3']);
    // A second line does not hide the first one, a line of the other kind may cross it.
    expect(b.p.guides![1].at).toBeGreaterThan(265); expect(c.p.guides![2].at).toBe(250);
    const d = setGuide(c.p, c.id, { slant: 80, at: 99.6, name: 'Lean' }); expect(d.guides![2]).toMatchObject({ slant: 45, at: 100, name: 'Lean' });
    expect(setGuide(d, c.id, { slant: 0 }).guides![2].slant).toBeUndefined(); expect(setGuide(d, c.id, { at: 100 })).toBe(d); expect(setGuide(d, 'gone', { at: 1 })).toBe(d);
    const e = removeGuide(d, a.id); expect(e.guides!.length).toBe(2);
    // The number and the key of a removed line are free again, and never double.
    const f = addGuide(e, 'level', 0); expect(f.p.guides!.map((g) => g.name).sort()).toEqual(['Guide 1', 'Guide 2', 'Lean']); expect(new Set(f.p.guides!.map((g) => g.id)).size).toBe(3);
    expect(p.guides).toBeUndefined();
  });
  test('a line can belong to one letter', () => { const q = { guides: [level(100), level(200, { only: 'a' })] }; expect(guidesOn(q, 'a').length).toBe(2); expect(guidesOn(q, 'b').length).toBe(1); });
  test('heights of the font move within limits', () => {
    expect(setGuide(p, 'xh', { at: 540 }).metrics.xh).toBe(540); expect(setGuide(p, 'xh', { at: 5000 }).metrics.xh).toBe(p.metrics.cap - 20); expect(setGuide(p, 'desc', { at: 50 }).metrics.desc).toBe(-40);
    for (const k of ['asc', 'cap', 'xh', 'desc', 'heb'] as const) { const [lo, hi] = rangeOf(p.metrics, k); expect(p.metrics[k]).toBeGreaterThanOrEqual(lo); expect(p.metrics[k]).toBeLessThanOrEqual(hi); }
  });
  test('slanted lines', () => { const g = upright(100, 45); expect(guideX(g, 200)).toBeCloseTo(300); expect(guideDist(g, { x: 310, y: 200 })).toBeCloseTo(10 * Math.SQRT1_2); expect(guideAt(g, { x: 350, y: 200 })).toBeCloseTo(150); });
});
describe('snapping', () => {
  test('to heights, own lines and points', () => {
    expect(snap(50, 494).p).toEqual({ x: 50, y: 500 }); expect(snap(50, 300)).toEqual({ p: { x: 50, y: 300 }, hit: null });
    expect(snap(50, 304, { guides: [level(300)] })).toEqual({ p: { x: 50, y: 300 }, hit: { y: 300 } });
    expect(snap(97, 304, { guides: [level(300), upright(100)] })).toEqual({ p: { x: 100, y: 300 }, hit: { y: 300, guide: 'u100' } });
    expect(snap(97, 300, { points: [{ x: 99, y: 0 }] }).hit).toEqual({ x: 99 });
  });
  test('a thick line touches with its middle or its edges', () => { const o = { half: 40, guides: [level(300), upright(100)] }; for (const [y, to] of [[303, 300], [263, 260], [336, 340]]) expect(snap(50, y, o).p.y).toBe(to); for (const [x, to] of [[103, 100], [63, 60], [136, 140]]) expect(snap(x, 200, o).p.x).toBe(to); });
  test('a slanted line is met at the height of the other line', () => { const r = snap(395, 304, { guides: [level(300), upright(100, 45)] }); expect(r.p.y).toBe(300); expect(r.p.x).toBeCloseTo(400); expect(r.hit).toEqual({ y: 300, guide: 'u100' }); });
});
test('guides and preview words are part of a backup, broken ones are left out', () => {
  const q: Project = { ...p, preview: 'Beezier\nHoney', guides: [level(300, { name: 'Bar', only: 'e' }), upright(80, 12)] }, back = parseProject(JSON.stringify(q));
  expect(back.guides).toEqual(q.guides); expect(back.preview).toBe(q.preview);
  const old = parseProject(JSON.stringify(p)); expect(old.guides).toBeUndefined(); expect(old.preview).toBeUndefined();
  const bad = parseProject(JSON.stringify({ ...p, preview: 7, guides: [null, { kind: 'level' }, { id: 'xh', kind: 'level', at: 3 }, { id: 'a', kind: 'wave', at: 3 }, { id: 'a', kind: 'upright', at: 1e9, slant: 900, only: 'abc' }, { id: 'a', kind: 'level', at: 3 }] }));
  expect(bad.guides).toEqual([{ id: 'a', name: '', kind: 'upright', at: 3000, slant: 45 }]); expect(bad.preview).toBeUndefined();
});
