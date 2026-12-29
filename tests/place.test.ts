import { expect, test } from 'vitest';
import type { Contour } from '../src/core/model/types';
import { contoursBounds } from '../src/core/geometry/curve';
import { placeLetters } from '../src/core/template/place';
import { DEFAULT_ORDER, describe } from '../src/core/charsets';
import { full } from './helpers';

const m = full('heebo').metrics;
const box = (x: number, y0: number, y1: number): Contour[] => [{ closed: true, nodes: [{ x, y: y0 }, { x: x + 40, y: y0 }, { x: x + 40, y: y1 }, { x, y: y1 }] }];
test('letters from plain paper get the right size and stand on the baseline', () => {
  // Written at a fifth of the font size; the second row sits lower on the page and hangs a "p" below its line.
  const u = 0.2, found = [{ contours: box(10, 900, 900 + m.cap * u), row: 0 }, { contours: box(90, 900, 900 + m.cap * u), row: 0 }, { contours: box(10, 400, 400 + m.xh * u), row: 1 }, { contours: box(90, 400 + m.desc * u, 400 + m.xh * u), row: 1 }];
  const r = placeLetters(found, ['H', 'E', 'x', 'p'], m), b = r.map((l) => contoursBounds(l.contours)!);
  expect(r.map((l) => l.char)).toEqual(['H', 'E', 'x', 'p']);
  for (const [i, lo, hi] of [[0, 0, m.cap], [1, 0, m.cap], [2, 0, m.xh], [3, m.desc, m.xh]]) { expect(b[i].x0).toBeCloseTo(0, 3); expect(b[i].y0).toBeCloseTo(lo, 0); expect(b[i].y1).toBeCloseTo(hi, 0); }
});
test('more shapes than letters: the rest is ignored', () => expect(placeLetters([{ contours: box(0, 0, 100), row: 0 }, { contours: box(80, 0, 100), row: 0 }], ['H'], m)).toHaveLength(1));
test('every character has a plain, unique name', () => {
  const names = DEFAULT_ORDER.map(describe);
  expect(names.filter((n) => /^Character|undefined/.test(n))).toEqual([]);
  expect(new Set(names).size).toBe(names.length);
  expect(describe('é')).toBe('Small e with acute accent'); expect(describe('ש')).toBe('Hebrew Shin');
  // Regular and final forms, written as codes because Hebrew text is easily misread in an editor.
  for (const [c, n] of [['\u05db', 'Kaf'], ['\u05da', 'final kaf'], ['\u05de', 'Mem'], ['\u05dd', 'final mem'], ['\u05e0', 'Nun'], ['\u05df', 'final nun'], ['\u05e4', 'Pe'], ['\u05e3', 'final pe'], ['\u05e6', 'Tsadi'], ['\u05e5', 'final tsadi']]) expect(describe(c)).toBe(`Hebrew ${n}`);
});
