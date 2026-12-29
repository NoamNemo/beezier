import { expect, test } from 'vitest';
import { DEFAULT_METRICS } from '../src/core/model/project';
import { contoursBounds, transform } from '../src/core/geometry/curve';
import { alignToLines, targetHeights } from '../src/core/trace/align';
import { traceLetter } from '../src/core/trace/trace';
import { letterImage, overlap } from './raster';
import { inked } from './helpers';

const o = { level: 0, smooth: 0.3, speck: 0.3 };
test.each(['heebo', 'frank', 'amatic'])('tracing a picture of %s letters gives them back', async (id) => {
  const letter = inked(id);
  for (const c of [...'aRg8&ש']) {
    const src = letter(c)!, r = await traceLetter(letterImage(src.contours, 700), c, DEFAULT_METRICS, o), a = contoursBounds(src.contours)!, b = contoursBounds(r.contours)!, k = (a.y1 - a.y0) / (b.y1 - b.y0);
    expect(overlap(src.contours, transform(r.contours, k, 0, 0, k, a.x0 - b.x0 * k, a.y0 - b.y0 * k)), `${id} ${c}`).toBeGreaterThan(0.94);
    const t = targetHeights(c, DEFAULT_METRICS);
    if (t) { expect(b.y0).toBeCloseTo(t[0], 0); expect(b.y1).toBeCloseTo(t[1], 0); }
    expect(r.contours.reduce((n, k) => n + k.nodes.length, 0), `${id} ${c} points`).toBeLessThan(90);
  }
});
test('white letters on a dark background work too', async () => {
  const src = inked('heebo')('R')!, r = await traceLetter(letterImage(src.contours, 500, 30, 230), 'R', DEFAULT_METRICS, o);
  expect(overlap(alignToLines(src.contours, 'R', DEFAULT_METRICS), r.contours)).toBeGreaterThan(0.94);
});
test('a blank picture gives no letter', async () => {
  const r = await traceLetter({ width: 200, height: 200, data: new Uint8ClampedArray(160000).fill(240) }, 'A', DEFAULT_METRICS, o);
  expect(r.contours).toEqual([]);
});
