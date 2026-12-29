import { AR } from '../../vendor/aruco.js';
import type { Contour, Pt } from '../model/types';
import { Bits, blobs, flattenLight, Gray, inkCount, keepBlobs, otsu, resize, RGBA, threshold, toGray, blur } from '../trace/image';
import { traceBits } from '../trace/trace';
import { BOX_H, BOX_TOP, BOX_W, cell, FRAME, MARKERS, MAX_PAGES, UNITS_PER_MM, pageChars } from './layout';
import { DICT } from './markers';

type H = number[];
/** Least-squares perspective map from page millimetres to image pixels. */
export function homography(from: Pt[], to: Pt[]): H {
  const A = Array.from({ length: 8 }, () => new Float64Array(9)), s = 100, q = 1000;
  from.forEach((p, i) => {
    const x = p.x / s, y = p.y / s, u = to[i].x / q, v = to[i].y / q;
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]] as [number[], number][])
      for (let a = 0; a < 8; a++) { for (let b = 0; b < 8; b++) A[a][b] += row[a] * row[b]; A[a][8] += row[a] * rhs; }
  });
  for (let c = 0; c < 8; c++) {
    let m = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    [A[c], A[m]] = [A[m], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j]; }
  }
  const h = A.map((r, i) => r[8] / r[i]);
  return [h[0] * q / s, h[1] * q / s, h[2] * q, h[3] * q / s, h[4] * q / s, h[5] * q, h[6] / s, h[7] / s, 1];
}
export const project = (h: H, p: Pt): Pt => { const w = h[6] * p.x + h[7] * p.y + 1; return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w }; };

export interface Found { page: number | null; h: H | null; markers: number }
const corners = (i: number): Pt[] => { const m = MARKERS[i]; return [{ x: m.x, y: m.y }, { x: m.x + m.w, y: m.y }, { x: m.x + m.w, y: m.y + m.h }, { x: m.x, y: m.y + m.h }]; };
/** Finds the corner squares in a photo or scan at any rotation. */
export function findPage(im: RGBA): Found {
  const det = new AR.Detector({ dictionaryName: DICT, maxHammingDistance: 4 }), seen = new Map<number, Pt[]>();
  for (const max of [1500, 1000, 2200, 700]) {
    const { im: s, k } = resize(im, max);
    for (const m of det.detect({ width: s.width, height: s.height, data: s.data }) as { id: number; corners: Pt[] }[])
      if (m.id < MAX_PAGES * 4 && !seen.has(m.id)) seen.set(m.id, m.corners.map((c) => ({ x: c.x / k, y: c.y / k })));
    const best = pick(seen);
    if (best && best.markers === 4) return best;
  }
  return pick(seen) ?? { page: null, h: null, markers: 0 };
}
function pick(seen: Map<number, Pt[]>): Found | null {
  const by = new Map<number, number[]>();
  for (const id of seen.keys()) by.set(id >> 2, [...(by.get(id >> 2) ?? []), id]);
  let best: Found | null = null;
  for (const [page, ids] of by) if (!best || ids.length > best.markers) {
    best = { page, markers: ids.length, h: ids.length >= 3 ? homography(ids.flatMap((id) => corners(id & 3)), ids.flatMap((id) => seen.get(id)!)) : null };
  }
  return best;
}
/** Used when the user marks the outer corners of the four squares by hand (clockwise from top-left). */
export const manualPage = (page: number, c: Pt[]): Found => ({ page, markers: 0, h: homography([{ x: 0, y: 0 }, { x: FRAME.w, y: 0 }, { x: FRAME.w, y: FRAME.h }, { x: 0, y: FRAME.h }], c) });

const S = 14, INSET = 0.7;
function sample(g: Gray, h: H, i: number): Gray {
  const { box: b } = cell(i), w = Math.round((BOX_W - INSET * 2) * S), hh = Math.round((BOX_H - INSET * 2) * S), d = new Float32Array(w * hh).fill(1);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const p = project(h, { x: b.x + INSET + (x + 0.5) / S, y: b.y + INSET + (y + 0.5) / S }), fx = p.x - 0.5, fy = p.y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= g.w || y0 + 1 >= g.h) continue;
    const tx = fx - x0, ty = fy - y0, o = y0 * g.w + x0;
    d[y * w + x] = (g.d[o] * (1 - tx) + g.d[o + 1] * tx) * (1 - ty) + (g.d[o + g.w] * (1 - tx) + g.d[o + g.w + 1] * tx) * ty;
  }
  return { w, h: hh, d };
}
export interface CellOptions { level: number; smooth: number }
export interface CellResult { char: string; contours: Contour[]; preview: Bits; empty: boolean; touchesEdge: boolean }
export const isBilevel = (g: Gray) => { let mid = 0; for (let i = 0; i < g.d.length; i += 3) if (g.d[i] > 0.12 && g.d[i] < 0.88) mid++; return mid / (g.d.length / 3) < 0.03; };

/** Black-and-white scans turn the pale guide lines black. Remove thin ink along the known line positions. */
function dropGuides(b: Bits, hebrew: boolean): Bits {
  const d = b.d.slice(), { w, h } = b, band = Math.round(0.45 * S), rows = [0, hebrew ? 600 : 500, ...(hebrew ? [] : [700]), -220].map((u) => Math.round(((BOX_TOP - u) / UNITS_PER_MM - INSET) * S));
  for (const r of rows) for (let x = 0; x < w; x++) {
    const above = r - band - 1, below = r + band + 1;
    if ((above >= 0 && b.d[above * w + x]) || (below < h && b.d[below * w + x])) continue;
    for (let y = Math.max(0, r - band); y <= Math.min(h - 1, r + band); y++) d[y * w + x] = 0;
  }
  return { w, h, d };
}
export async function readCell(g: Gray, h: H, i: number, char: string, bilevel: boolean, o: CellOptions): Promise<CellResult> {
  const raw = blur(flattenLight(sample(g, h, i), 4), 1 + o.smooth * 2);
  const t = Math.max(0.5, Math.min(0.74, otsu(raw))) + o.level * 0.2;
  let bits = threshold(raw, Math.max(0.2, Math.min(0.84, t)));
  if (bilevel) bits = dropGuides(bits, /[\u0590-\u05ff]/.test(char));
  const mm2 = S * S, e = 2;
  let touchesEdge = false;
  bits = keepBlobs(bits, (k) => {
    if (k.area < 0.12 * mm2) return false;
    if (k.x0 < e || k.y0 < e || k.x1 > bits.w - 1 - e || k.y1 > bits.h - 1 - e) {
      // Slivers of the printed box border hug the edge; real writing reaches well inside.
      if (Math.min(k.x1 - k.x0, k.y1 - k.y0) < 0.9 * S) return false;
      touchesEdge = true;
    }
    return true;
  });
  const empty = inkCount(bits) < 0.25 * mm2, u = UNITS_PER_MM;
  const contours = empty ? [] : await traceBits(bits, (p) => ({ x: (p.x / S + INSET) * u, y: BOX_TOP - (p.y / S + INSET) * u }), o);
  return { char, contours, preview: bits, empty, touchesEdge };
}
export interface PageResult { page: number; cells: CellResult[]; pxPerMm: number }
export const pixelsPerMm = (h: H) => { const a = project(h, { x: 0, y: 0 }), b = project(h, { x: FRAME.w, y: 0 }); return Math.hypot(a.x - b.x, a.y - b.y) / FRAME.w; };
export async function readPage(im: RGBA, found: Found, custom: string[][], o: CellOptions, progress?: (f: number) => void): Promise<PageResult> {
  if (found.page === null || !found.h) throw new Error('No template page was found in this picture.');
  const chars = pageChars(found.page, custom);
  if (!chars) throw new Error('This page has your own characters on it, but it belongs to another font project.');
  const g = toGray(im), bilevel = isBilevel(g), cells: CellResult[] = [];
  for (let i = 0; i < chars.length; i++) { cells.push(await readCell(g, found.h, i, chars[i], bilevel, o)); progress?.((i + 1) / chars.length); }
  return { page: found.page, cells, pxPerMm: pixelsPerMm(found.h) };
}

export interface Letter { x0: number; y0: number; x1: number; y1: number; row: number; contours: Contour[]; bits: Bits }
/** Letters on plain paper, without a template: finds them in reading order. Contours are in pixels, y up. */
export async function findLetters(src: RGBA, o: CellOptions, rtl: boolean): Promise<Letter[]> {
  const { im } = resize(src, 2400), g = blur(flattenLight(toGray(im), 24), 1 + o.smooth);
  const all = threshold(g, Math.max(0.35, Math.min(0.8, otsu(g))) + o.level * 0.25), { labels, list } = blobs(all);
  // Typical letter height, leaving dots, commas and specks out of the count.
  const heights = list.filter((k) => k.area > 30).map((k) => k.y1 - k.y0).sort((a, b) => a - b), tall = heights[Math.floor((heights.length - 1) * 0.9)] ?? 0, ref = tall && median(heights.filter((h) => h > tall * 0.4));
  if (!ref) return [];
  type G = { x0: number; y0: number; x1: number; y1: number; ids: number[] };
  const parts: G[] = list.filter((k) => k.area > ref * ref * 0.004 && k.area < all.w * all.h * 0.2 && Math.max(k.x1 - k.x0, k.y1 - k.y0) > ref * 0.08).map((k) => ({ x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1, ids: [k.label] }));
  // Join dots and accents with the letter they belong to.
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < parts.length && !again; i++) for (let j = i + 1; j < parts.length && !again; j++) {
      const a = parts[i], b = parts[j], ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), gap = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
      const small = Math.min(a.y1 - a.y0, b.y1 - b.y0) < ref * 0.45, total = Math.max(a.y1, b.y1) - Math.min(a.y0, b.y0);
      if (ov > 0.45 * Math.min(a.x1 - a.x0 + 1, b.x1 - b.x0 + 1) && gap < ref * 0.6 && (small || gap < 0) && total < ref * 2) {
        parts[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), ids: [...a.ids, ...b.ids] };
        parts.splice(j, 1); again = true;
      }
    }
  }
  const rows: G[][] = [];
  for (const p of [...parts].sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1)) {
    const c = (p.y0 + p.y1) / 2, row = rows.find((r) => { const y0 = median(r.map((k) => k.y0)), y1 = median(r.map((k) => k.y1)); return c > y0 - ref * 0.4 && c < y1 + ref * 0.4; });
    if (row) row.push(p); else rows.push([p]);
  }
  const out: Letter[] = [];
  for (const [row, r] of rows.entries()) for (const p of r.sort((a, b) => (rtl ? b.x0 - a.x0 : a.x0 - b.x0))) {
    const m = 3, w = p.x1 - p.x0 + 1 + m * 2, h = p.y1 - p.y0 + 1 + m * 2, d = new Uint8Array(w * h), ids = new Set(p.ids);
    for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (ids.has(labels[y * all.w + x])) d[(y - p.y0 + m) * w + x - p.x0 + m] = 1;
    const bits = { w, h, d };
    // Trace at letter scale (1000 units per typical letter height) so curve fitting behaves the same for any photo.
    const k = 700 / ref;
    out.push({ ...p, row, bits, contours: await traceBits(bits, (q) => ({ x: (q.x + p.x0 - m) * k, y: -(q.y + p.y0 - m) * k }), o) });
  }
  return out;
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
