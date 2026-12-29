import { parsePath } from '../trace/path';
import type { Cap, Contour, Glyph, Metrics, Pt } from './types';

/** A ready-made alphabet, converted from an open source font by scripts/build-starters.ts. */
export interface StarterFile {
  id: string; name: string; look: string; copyright: string; metrics: Metrics; space: number;
  /** Letters are centre lines, not filled shapes. */
  line?: boolean;
  /** d: one path per contour, "-" in front marks a hole. s: side bearings. w: line widths. */
  glyphs: Record<string, { d: string[]; s?: [number, number]; w?: number[] }>;
}
export function encodeContours(cs: Contour[]): string[] {
  const r = (n: number) => String(Math.round(n)), p = (q: Pt) => `${r(q.x)} ${r(q.y)}`;
  return cs.map((c) => {
    let d = `M${p(c.nodes[0])}`;
    const n = c.nodes.length;
    for (let i = 0; i < (c.closed ? n : n - 1); i++) {
      const a = c.nodes[i], b = c.nodes[(i + 1) % n];
      d += a.out || b.in ? `C${p(a.out ?? a)} ${p(b.in ?? b)} ${p(b)}` : i === n - 1 ? '' : `L${p(b)}`;
    }
    return (c.mode === 'hole' ? '-' : '') + d + (c.closed ? 'Z' : '');
  });
}
export function starterContours(f: StarterFile, char: string, cap: Cap = 'round'): Contour[] {
  const g = f.glyphs[char];
  if (!g) return [];
  return g.d.flatMap((d, i) => parsePath(d.replace(/^-/, ''), (p) => p, true).map((c): Contour => (f.line ? { ...c, stroke: { width: g.w?.[i] ?? 80, cap } } : { ...c, mode: d[0] === '-' ? 'hole' : 'solid' })));
}
export function starterGlyph(f: StarterFile, char: string, cap: Cap = 'round'): Partial<Glyph> {
  const contours = starterContours(f, char, cap), s = f.glyphs[char]?.s;
  return contours.length ? { contours, from: f.id, ...(s ? { spacing: { l: s[0], r: s[1] } } : {}) } : {};
}
