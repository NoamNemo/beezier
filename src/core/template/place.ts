import { zoneOf } from '../charsets';
import { contoursBounds, transform } from '../geometry/curve';
import type { Contour, Metrics } from '../model/types';

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
/** Letters found on plain paper → font size. Each row finds its own baseline from the letters that stand on it. */
export function placeLetters(found: { contours: Contour[]; row: number }[], chars: string[], m: Metrics): { char: string; contours: Contour[] }[] {
  const all = found.slice(0, chars.length).flatMap((l, i) => { const b = contoursBounds(l.contours); return b ? [{ char: chars[i], row: l.row, cs: l.contours, b, z: zoneOf(chars[i]) }] : []; });
  const sizes = all.flatMap(({ z, b }) => (z?.top && z.bottom ? [((z.top === 'heb' ? m.heb : m[z.top]) - (z.bottom === 'base' ? 0 : m.desc)) / Math.max(1, b.y1 - b.y0)] : []));
  const k = sizes.length ? median(sizes) : 1, base = new Map<number, number>();
  for (const row of new Set(all.map((l) => l.row))) {
    const r = all.filter((l) => l.row === row), on = r.filter((l) => l.z?.bottom === 'base').map((l) => l.b.y0), hang = r.filter((l) => l.z?.bottom === 'desc').map((l) => l.b.y0 - m.desc / k);
    base.set(row, on.length ? median(on) : hang.length ? median(hang) : Math.min(...r.map((l) => l.b.y0)));
  }
  return all.map((l) => ({ char: l.char, contours: transform(l.cs, k, 0, 0, k, -l.b.x0 * k, -base.get(l.row)! * k) }));
}
