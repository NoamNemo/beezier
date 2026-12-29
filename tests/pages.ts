import { expect } from 'vitest';
import { transform } from '../src/core/geometry/curve';
import { pageChars } from '../src/core/template/layout';
import { findPage, readPage } from '../src/core/template/read';
import { filledPage, overlap, photograph, Shot } from './raster';
import { inked } from './helpers';

export const scan = (w: number, h: number): Shot => ({ width: w, height: h, corners: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] });
export const turned = (w: number, h: number, deg: number): Shot => {
  const a = (deg * Math.PI) / 180, W = Math.ceil(Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))), H = Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)));
  return { width: W, height: H, corners: [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => ({ x: W / 2 + (x * Math.cos(a) - y * Math.sin(a)) / 2, y: H / 2 + (x * Math.sin(a) + y * Math.cos(a)) / 2 })) };
};
export const photo: Shot = { width: 2400, height: 3200, corners: [{ x: 260, y: 330 }, { x: 2130, y: 220 }, { x: 2310, y: 2960 }, { x: 90, y: 2860 }], shadow: 0.45, noise: 0.06 };
const letter = inked('line'), pages = new Map<number, ReturnType<typeof filledPage>>();
/** Photographs a filled page, reads it back and compares every letter with what was drawn. */
export async function check(page: number, shot: Shot, least: number, median: number) {
  const src = pages.get(page) ?? pages.set(page, filledPage(page, [], (c) => letter(c))).get(page)!, im = photograph(src, shot), found = findPage(im);
  expect(found.page).toBe(page);
  expect(found.markers).toBe(4);
  const r = await readPage(im, found, [], { level: 0, smooth: 0.3 }), chars = pageChars(page, [])!;
  expect(r.cells.map((c) => c.char)).toEqual(chars);
  const score = r.cells.map((c) => { const g = letter(c.char)!; return { c: c.char, v: c.empty ? 0 : overlap(transform(g.contours, 1, 0, 0, 1, src.at.get(c.char)!, 0), c.contours) }; }).sort((a, b) => a.v - b.v);
  const text = score.slice(0, 6).map((s) => `${s.c} ${s.v.toFixed(2)}`).join(', ');
  if (process.env.SHOW) console.log(page, 'median', score[score.length >> 1].v.toFixed(3), 'lowest', text);
  expect(score[score.length >> 1].v, `median, lowest: ${text}`).toBeGreaterThan(median);
  expect(score[0].v, `lowest: ${text}`).toBeGreaterThan(least);
}
