import { init, potrace } from 'esm-potrace-wasm';
import { contoursBounds, flatten, polyArea, transform } from '../geometry/curve';
import { refit } from '../geometry/fit';
import type { Contour, Metrics, Pt } from '../model/types';
import { targetHeights } from './align';
import { parsePath } from './path';
import { Bits, blur, flattenLight, Gray, invert, isDark, keepBlobs, otsu, RGBA, threshold, toGray } from './image';

export interface TraceOptions { smooth: number }
/** Potrace: bitmap → curves, then cleaned so points sit where a type designer would put them. */
export async function traceBits(b: Bits, f: (p: Pt) => Pt, o: TraceOptions): Promise<Contour[]> {
  await init();
  const data = new Uint8ClampedArray(b.d.length * 4);
  for (let i = 0; i < b.d.length; i++) { const v = b.d[i] ? 0 : 255; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  const paths = await potrace({ width: b.w, height: b.h, data } as unknown as ImageData, { pathonly: true, extractcolors: false, turdsize: 4, turnpolicy: 4, alphamax: 0.9 + o.smooth * 0.4, opticurve: 1, opttolerance: 0.2 + o.smooth * 0.5 });
  // Potrace answers in tenths of a pixel, counted from the bottom edge.
  const cs = paths.flatMap((d) => parsePath(d, (p) => f({ x: p.x / 10, y: b.h - p.y / 10 })));
  const area = cs.map((c) => polyArea(flatten(c, 30, 0.2)));
  const sign = Math.sign(area.reduce((m, a) => (Math.abs(a) > Math.abs(m) ? a : m), 0));
  return cs.map((c, i): Contour => {
    const pts = flatten(c, 8, 0.07);
    if (area[i] < 0) pts.reverse();
    return { ...refit(pts, 1 + o.smooth * 3), mode: Math.sign(area[i]) === sign ? 'solid' : 'hole' };
  }).filter((c) => c.nodes.length > 1);
}
/** Photo or scan → clean black and white. `level` nudges the automatic threshold, 0 = automatic. */
export function binarize(g: Gray, o: { level: number; smooth: number; speck: number; min?: number; max?: number }): Bits {
  let n = isDark(g) ? invert(g) : g;
  n = flattenLight(n);
  n = blur(n, (o.smooth * Math.max(g.w, g.h)) / 220);
  const t = Math.max(o.min ?? 0.25, Math.min(o.max ?? 0.85, otsu(n))) + o.level * 0.3;
  return keepBlobs(threshold(n, Math.max(0.04, Math.min(0.97, t))), (k) => k.area >= o.speck);
}
export interface SingleOptions { level: number; smooth: number; speck: number }
/** One picture of one letter → outline sitting on the guide lines. */
export async function traceLetter(im: RGBA, char: string, m: Metrics, o: SingleOptions): Promise<{ contours: Contour[]; bits: Bits; place: { x: number; y: number; k: number } }> {
  const bits = binarize(toGray(im), { ...o, speck: 6 + o.speck * o.speck * im.width * im.height * 0.004 });
  const px = await traceBits(bits, (p) => ({ x: (p.x * 1000) / im.height, y: (-p.y * 1000) / im.height }), o), b = contoursBounds(px);
  if (!b) return { contours: [], bits, place: { x: 0, y: 0, k: 1 } };
  const [y0, y1] = targetHeights(char, m) ?? [0, m.cap], k = (y1 - y0) / (b.y1 - b.y0), dy = y0 - b.y0 * k, dx = -b.x0 * k;
  return { contours: transform(px, k, 0, 0, k, dx, dy), bits, place: { x: dx, y: dy, k: (k * 1000) / im.height } };
}
