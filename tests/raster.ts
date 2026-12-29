/** Small software renderer for tests: draws filled shapes, builds printed pages and distorts them like a phone photo. */
import { flatten } from '../src/core/geometry/curve';
import { shape } from '../src/core/geometry/outline';
import type { Contour, Pt } from '../src/core/model/types';
import type { RGBA } from '../src/core/trace/image';
import { BOX_TOP, cell, FRAME, MARKERS, pageChars, UNITS_PER_MM } from '../src/core/template/layout';
import { markerGrid } from '../src/core/template/markers';
import { homography, project } from '../src/core/template/read';

type Fill = (i: number, cover: number) => void;
/** Non-zero winding fill with 4× vertical and exact horizontal anti-aliasing. */
export function fill(w: number, h: number, polys: Pt[][], put: Fill) {
  const SUB = 4, row = new Float32Array(w), rows: { x0: number; x1: number; y0: number; y1: number; d: number }[][] = [];
  let lo = h, hi = 0;
  for (const p of polys) for (const q of p) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
  lo = Math.max(0, Math.floor(lo)); hi = Math.min(h, Math.ceil(hi));
  for (const p of polys) for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], up = a.y < b.y, [s, e] = up ? [a, b] : [b, a];
    if (s.y === e.y) continue;
    const g = { x0: s.x, y0: s.y, x1: e.x, y1: e.y, d: up ? 1 : -1 };
    for (let y = Math.max(lo, Math.floor(s.y)); y < Math.min(hi, Math.ceil(e.y)); y++) (rows[y] ??= []).push(g);
  }
  for (let y = lo; y < hi; y++) {
    if (!rows[y]) continue;
    let from = w, to = 0;
    for (let s = 0; s < SUB; s++) {
      const Y = y + (s + 0.5) / SUB, xs = rows[y].filter((g) => g.y0 <= Y && Y < g.y1).map((g) => ({ x: g.x0 + ((Y - g.y0) * (g.x1 - g.x0)) / (g.y1 - g.y0), d: g.d })).sort((a, b) => a.x - b.x);
      let wind = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        if (!(wind += xs[i].d)) continue;
        const x0 = Math.max(0, xs[i].x), x1 = Math.min(w, xs[i + 1].x);
        if (x1 <= x0) continue;
        from = Math.min(from, Math.floor(x0)); to = Math.max(to, Math.ceil(x1));
        for (let x = Math.floor(x0); x < x1; x++) row[x] += (Math.min(x + 1, x1) - Math.max(x, x0)) / SUB;
      }
    }
    for (let x = from; x < to; x++) if (row[x]) { put(y * w + x, Math.min(1, row[x])); row[x] = 0; }
  }
}
export const polysOf = (cs: Contour[], f: (p: Pt) => Pt) => cs.map((c) => flatten(c, 12, 0.1).map(f));
export const solid = (cs: Contour[]) => shape(cs, { weight: 0, round: 0, roundOuter: true, roundInner: true, keepHeight: false }).contours;
/** Overlap of two drawings, 0..1. */
export function overlap(a: Contour[], b: Contour[]): number {
  const W = 260, H = 260, grid = (cs: Contour[]) => { const g = new Float32Array(W * H); fill(W, H, polysOf(solid(cs), (p) => ({ x: p.x / 5 + 25, y: (900 - p.y) / 5 })), (i, c) => (g[i] = Math.max(g[i], c))); return g; };
  const x = grid(a), y = grid(b);
  let n = 0, u = 0;
  x.forEach((v, i) => { n += Math.min(v, y[i]); u += Math.max(v, y[i]); });
  return u ? n / u : 1;
}
export function letterImage(cs: Contour[], size: number, paper = 240, ink = 30): RGBA {
  const k = size / 1200, data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = paper;
  fill(size, size, polysOf(cs, (p) => ({ x: (p.x + 200) * k, y: (900 - p.y) * k })), (i, c) => { for (let j = 0; j < 3; j++) data[i * 4 + j] = paper + (ink - paper) * c; });
  return { width: size, height: size, data };
}
export const PX = 9, EDGE = 14;
/** A printed and filled-in template page at 9 pixels per millimetre. Letters sit in the middle of their boxes. */
export function filledPage(page: number, custom: string[][], letter: (c: string) => { contours: Contour[]; width: number } | null): RGBA & { at: Map<string, number> } {
  const w = (FRAME.w + EDGE * 2) * PX, h = (FRAME.h + EDGE * 2) * PX, data = new Uint8ClampedArray(w * h * 4).fill(255), at = new Map<string, number>();
  const draw = (polys: Pt[][], col: number[]) => fill(w, h, polys, (i, c) => { for (let j = 0; j < 3; j++) data[i * 4 + j] += (col[j] - data[i * 4 + j]) * c; });
  const mm = (x: number, y: number): Pt => ({ x: (x + EDGE) * PX, y: (y + EDGE) * PX });
  const box = (x: number, y: number, bw: number, bh: number, col: number[]) => draw([[mm(x, y), mm(x + bw, y), mm(x + bw, y + bh), mm(x, y + bh)]], col);
  MARKERS.forEach((m, k) => { const g = markerGrid(page * 4 + k), s = m.w / g.length; g.forEach((r, y) => r.forEach((b, x) => { if (b) box(m.x + x * s, m.y + y * s, s, s, [0, 0, 0]); })); });
  (pageChars(page, custom) ?? []).forEach((c, i) => {
    const { box: b, label } = cell(i), g = letter(c);
    const line = [218, 222, 230], blue = [184, 224, 245], t = 0.18;
    box(b.x, b.y - t / 2, b.w, t, line); box(b.x, b.y + b.h - t / 2, b.w, t, line); box(b.x - t / 2, b.y, t, b.h, line); box(b.x + b.w - t / 2, b.y, t, b.h, line);
    for (const u of [0, 500, 700, -220]) { const y = b.y + (BOX_TOP - u) / UNITS_PER_MM; for (let x = 1; x < b.w - 1.4; x += u ? 1.4 : 0.7) box(b.x + x, y - 0.11, 0.7, u ? 0.16 : 0.25, blue); }
    box(label.x, label.y + 1, 2.5, 2.8, [64, 72, 92]);
    if (!g) return;
    const x0 = (b.w * UNITS_PER_MM - g.width) / 2;
    at.set(c, x0);
    draw(polysOf(g.contours, (p) => mm(b.x + (p.x + x0) / UNITS_PER_MM, b.y + (BOX_TOP - p.y) / UNITS_PER_MM)), [25, 25, 40]);
  });
  return { width: w, height: h, data, at };
}
export interface Shot { width: number; height: number; corners: Pt[]; shadow?: number; noise?: number; bilevel?: boolean }
/** Photographs a page so that its corners land on the given points. */
export function photograph(src: RGBA, s: Shot): RGBA {
  const back = homography(s.corners, [{ x: 0, y: 0 }, { x: src.width, y: 0 }, { x: src.width, y: src.height }, { x: 0, y: src.height }]);
  const { width: w, height: h } = s, data = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, light = 1 - (s.shadow ?? 0) * (0.5 + 0.5 * Math.tanh(((x / w) * 1.3 + (y / h) * 0.7 - 1) * 5)), n = (s.noise ?? 0) * rnd() * 255;
    const px = [0, 0, 0];
    // Average four samples, like a camera sensor.
    for (const [ax, ay] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const p = project(back, { x: x + ax, y: y + ay }), X = Math.floor(p.x), Y = Math.floor(p.y), i = (Y * src.width + X) * 4;
      const on = X >= 0 && Y >= 0 && X < src.width && Y < src.height;
      for (let j = 0; j < 3; j++) px[j] += (on ? src.data[i + j] : [120, 95, 70][j]) / 4;
    }
    for (let j = 0; j < 3; j++) data[o + j] = px[j] * light + n;
    if (s.bilevel) { const v = data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11 > 205 ? 255 : 0; data[o] = data[o + 1] = data[o + 2] = v; }
    data[o + 3] = 255;
  }
  return { width: w, height: h, data };
}
