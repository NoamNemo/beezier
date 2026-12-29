import { isHebrew } from '../charsets';
import type { Bounds, Metrics, Outline, Pt } from '../model/types';
import { flatten } from './curve';

/** Left/right ink edges on horizontal slices. `null` = no ink at that height. */
export interface Profile { y0: number; step: number; l: (number | null)[]; r: (number | null)[] }
const STEP = 20;
export function profile(polys: Pt[][], y0: number, y1: number): Profile {
  const n = Math.max(1, Math.floor((y1 - y0) / STEP)), l: (number | null)[] = Array(n).fill(null), r: (number | null)[] = Array(n).fill(null);
  const put = (i: number, x: number) => { if (i < 0 || i >= n) return; l[i] = l[i] === null ? x : Math.min(l[i]!, x); r[i] = r[i] === null ? x : Math.max(r[i]!, x); };
  for (const p of polys) for (let k = 0; k < p.length; k++) {
    const a = p[k], b = p[(k + 1) % p.length], lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    for (let i = Math.max(0, Math.ceil((lo - y0) / STEP - 0.5)); i < n; i++) {
      const y = y0 + (i + 0.5) * STEP;
      if (y > hi) break;
      put(i, hi === lo ? a.x : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
    }
  }
  return { y0, step: STEP, l, r };
}
const DEPTH = 90;
/** Even visual spacing: open or round sides get tighter bearings than straight ones. */
export function autoBearings(polys: Pt[][], b: Bounds, m: Metrics, target: number, char: string): { l: number; r: number } {
  const top = isHebrew(char) ? m.heb : b.y1 > m.xh * 1.2 ? m.cap : m.xh;
  let y0 = 0, y1 = top;
  // Small marks such as . - ' are judged on their own height.
  if (b.y1 - b.y0 < m.xh * 0.6 || b.y1 < top * 0.4 || b.y0 > top * 0.5) { y0 = b.y0; y1 = Math.max(b.y1, b.y0 + STEP); }
  const p = profile(polys, y0, y1);
  const mean = (f: (i: number) => number) => p.l.reduce<number>((s, _, i) => s + Math.min(DEPTH, f(i)), 0) / p.l.length;
  const gl = mean((i) => (p.l[i] === null ? DEPTH : p.l[i]! - b.x0)), gr = mean((i) => (p.r[i] === null ? DEPTH : b.x1 - p.r[i]!));
  const fit = (g: number) => Math.round(Math.max(target * 0.12, target - g * 0.95));
  return { l: fit(gl), r: fit(gr) };
}
export interface Edge { char: string; adv: number; p: Profile }
export function edgeOf(char: string, o: Outline): Edge {
  return { char, adv: o.advance, p: profile(o.contours.map((c) => flatten(c, 40, 0.3)), -40, 760) };
}
/** Average white space between two letters, and the tightest spot. `at` limits the average to heights where that side has ink. */
export function gapBetween(a: Edge, b: Edge, target: number, at?: 'a' | 'b'): { mean: number; min: number } {
  const far = target * 2 + 200;
  let sum = 0, n = 0, min = Infinity;
  for (let i = 0; i < a.p.l.length; i++) {
    const r = a.p.r[i], l = b.p.l[i], inA = r !== null, inB = l !== null;
    if (at ? (at === 'a' ? inA : inB) : inA || inB) { sum += Math.min(far, (inA ? a.adv - r! : far) + (inB ? l! : far)); n++; }
    // Look at neighbouring slices too, so diagonals never collide.
    for (let k = -3; k <= 3; k++) { const l2 = b.p.l[i + k]; if (inA && l2 != null) min = Math.min(min, a.adv - r! + l2 + Math.abs(k) * 6); }
  }
  return { mean: n ? sum / n : 0, min };
}
/** Kerning that closes `strength` of the white space beyond `normal`, but never lets letters touch. */
export function kernPair(gap: { mean: number; min: number }, target: number, normal: number, strength: number): number {
  const excess = gap.mean - normal, floor = target * 1.05;
  let k = excess > 0 ? -excess * strength : 0;
  if (gap.min + k < floor) k = gap.min < floor * 0.35 ? floor * 0.35 - gap.min : Math.min(0, floor - gap.min);
  k = Math.max(-160, Math.round(k));
  return Math.abs(k) < 12 ? 0 : k;
}
