import { zoneOf } from '../charsets';
import { contoursBounds, transform } from '../geometry/curve';
import type { Contour, Metrics } from '../model/types';

const OVER = 10;
/** Where the top and bottom of a letter belong. Curves overshoot slightly, as in every professional font. */
export function targetHeights(char: string, m: Metrics): [number, number] | null {
  const z = zoneOf(char);
  if (!z || !z.top || !z.bottom) return null;
  const top = z.top === 'heb' ? m.heb : m[z.top], bottom = z.bottom === 'base' ? 0 : m.desc;
  return [bottom - (z.round === 'both' || z.round === 'bottom' ? OVER : 0), top + (z.round === 'both' || z.round === 'top' ? OVER : 0)];
}
/** Moves a letter onto the guide lines. strength 0..1 keeps some of the hand-drawn bounce. */
export function alignToLines(cs: Contour[], char: string, m: Metrics, strength = 1): Contour[] {
  const b = contoursBounds(cs), z = zoneOf(char), t = targetHeights(char, m);
  if (!b || !z || (!t && z.bottom !== 'base')) return cs;
  const y0 = b.y0 + ((t ? t[0] : 0) - b.y0) * strength, y1 = t ? b.y1 + (t[1] - b.y1) * strength : null;
  const size = y1 === null ? 1 : (y1 - y0) / Math.max(1, b.y1 - b.y0);
  if (size < 0.5 || size > 2 || Math.abs(y0 - b.y0) > 350) return cs;
  let out = cs;
  // A few rounds, because the thickness of pen lines does not scale with their centre line.
  for (let i = 0; i < 4; i++) {
    const c = contoursBounds(out)!, k = y1 === null ? 1 : (y1 - y0) / Math.max(1, c.y1 - c.y0), dy = y0 - c.y0 * k;
    if (Math.abs(k - 1) < 0.002 && Math.abs(c.y0 - y0) < 0.5) break;
    out = transform(out, k, 0, 0, k, c.x0 * (1 - k), dy);
  }
  return out;
}
