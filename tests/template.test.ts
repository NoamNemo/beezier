import { describe, expect, test } from 'vitest';
import { ALL_SETS, charsOf, decompose } from '../src/core/charsets';
import { pageChars, pagesFor, SETS } from '../src/core/template/layout';
import { findLetters, findPage, readPage } from '../src/core/template/read';
import { check, scan, turned } from './pages';
import { inked } from './helpers';
import { fill, filledPage, polysOf } from './raster';

describe('template pages', () => {
  test('flat scan, 200 dpi', () => check(0, scan(1638, 2189), 0.93, 0.96));
  test('scan upside down', () => check(1, turned(1638, 2189, 180), 0.9, 0.94));
  test('scan sideways and slightly crooked', () => check(5, turned(1638, 2189, 93), 0.85, 0.93));
  test('empty boxes are skipped', async () => {
    const letter = inked('heebo'), im = filledPage(0, [], (c) => ('AEF'.includes(c) ? letter(c) : null));
    const r = await readPage(im, findPage(im), [], { level: 0, smooth: 0.3 });
    expect(r.cells.filter((c) => !c.empty).map((c) => c.char)).toEqual(['A', 'E', 'F']);
  });
  test('a photo without a template page is reported as such', () => {
    expect(findPage({ width: 800, height: 600, data: new Uint8ClampedArray(800 * 600 * 4).fill(200) }).page).toBeNull();
  });
  test('the pages of an alphabet hold all its characters, once', () => {
    for (const s of SETS) {
      const pages = pagesFor(s, [s.id]), all = pages.flatMap((p) => pageChars(p, [])!), own = charsOf([s.id]).filter((c) => !decompose(c));
      expect([...all].sort(), s.id).toEqual([...own].sort());
      expect(pages.every((p) => pageChars(p, [])!.length <= 36)).toBe(true);
    }
  });
  test('two alphabets never ask for the same character twice', () => {
    const all = SETS.flatMap((s) => pagesFor(s, ALL_SETS).flatMap((p) => pageChars(p, [])!));
    expect(new Set(all).size).toBe(all.length);
  });
  test('pages that were printed earlier keep their meaning', () => {
    // The characters of the first printed template. New ones may only be added behind them.
    const first = ['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij', 'klmnopqrstuvwxyz0123456789.,:;!?\'"-_', '()[]{}/\\|@#$%&*+=<>^~`', '´ˋˆ˜¨˚ˇ¯˘˙˝¸˛ßæœÆŒøØðÐþÞłŁđĐ‘’“”–—…•', '«»‹›¡¿€£¥©®°×÷·', '\u05d0\u05d1\u05d2\u05d3\u05d4\u05d5\u05d6\u05d7\u05d8\u05d9\u05db\u05da\u05dc\u05de\u05dd\u05e0\u05df\u05e1\u05e2\u05e4\u05e3\u05e6\u05e5\u05e7\u05e8\u05e9\u05ea\u05be\u05f3\u05f4\u20aa'];
    first.forEach((t, i) => expect(pageChars(i, [])!.join('').startsWith(t), `page ${i}`).toBe(true));
  });
});
test('letters on plain paper are found in reading order, dots attached', async () => {
  const letter = inked('heebo'), W = 1500, H = 900, data = new Uint8ClampedArray(W * H * 4).fill(235);
  ['Hij!', 'gâ?;'].forEach((row, r) => [...row].forEach((c, i) => fill(W, H, polysOf(letter(c)!.contours, (p) => ({ x: 120 + i * 330 + p.x * 0.35, y: 330 + r * 400 - p.y * 0.35 })), (k, v) => { for (let j = 0; j < 3; j++) data[k * 4 + j] = 235 - 200 * v; })));
  const got = await findLetters({ width: W, height: H, data }, { level: 0, smooth: 0.3 }, false);
  if (process.env.SHOW) console.log(got.map((g) => `${g.row}: ${g.x0}-${g.x1} × ${g.y0}-${g.y1}`).join(' | '));
  expect(got.length).toBe(8);
  expect(got.map((g) => g.row)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  expect(got[1].contours.filter((c) => c.mode !== 'hole').length).toBe(2);
});
