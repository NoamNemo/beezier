import { essentials, isMark, zoneOf } from './charsets';
import { contoursBounds, flatten, polyArea } from './geometry/curve';
import { simplify } from './geometry/fit';
import { isDrawn } from './model/project';
import type { Glyph, Outline, Project } from './model/types';
import { alignToLines, targetHeights } from './trace/align';

export type IssueId = 'missing' | 'lines' | 'thickness' | 'specks' | 'points' | 'unfinished' | 'tight';
/** level: fix = worth fixing, tip = nice to know. */
export interface Issue { id: IssueId; level: 'fix' | 'tip'; title: string; detail: string; chars: string[]; fix?: string }
const quote = (cs: string[]) => cs.join(' ');
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };
const own = (p: Project) => p.order.map((c) => p.glyphs[c]).filter((g) => g?.contours.length && !g.components);
/** Letters written, traced or drawn by the user, as opposed to ready-made ones. */
const userMade = (g: Glyph) => !g.from;
const group = (c: string) => (/[א-ת]/.test(c) ? 'heb' : /\p{Lu}/u.test(c) ? 'upper' : /\p{L}/u.test(c) ? 'lower' : /\d/.test(c) ? 'digit' : null);

export function offLines(p: Project): string[] {
  return own(p).filter((g) => {
    const t = userMade(g) && targetHeights(g.char, p.metrics), b = t && contoursBounds(g.contours);
    if (!t || !b) return false;
    // Pens with round ends reach past their centre line; contoursBounds already counts that.
    return Math.abs(b.y0 - t[0]) > 22 || Math.abs(b.y1 - t[1]) > 22;
  }).map((g) => g.char);
}
export function specksIn(g: Glyph): number[] {
  if (g.contours.length < 2) return [];
  const area = g.contours.map((c) => (c.stroke ? Infinity : Math.abs(polyArea(flatten(c, 30, 0.3)))));
  return area.flatMap((a, i) => (a < 260 ? [i] : []));
}
const unfinished = (g: Glyph) => g.contours.flatMap((c, i) => (!c.stroke && (c.nodes.length < 2 || (!c.nodes.some((n) => n.in || n.out) && c.nodes.length < 3)) ? [i] : []));
const heavy = (g: Glyph) => !g.from && g.contours.reduce((n, c) => n + c.nodes.length, 0) > 140;

export function checkFont(p: Project, outline: (c: string) => Outline): Issue[] {
  const out: Issue[] = [], need = essentials(p.sets), missing = need.filter((c) => !isDrawn(p, c));
  if (missing.length) out.push({ id: 'missing', level: missing.length > need.length / 2 ? 'tip' : 'fix', title: `${many(missing.length, 'common character is', 'common characters are')} empty`, detail: 'People will see another font in their place.', chars: missing, fix: 'Fill with ready-made ones' });
  const off = offLines(p);
  if (off.length) out.push({ id: 'lines', level: 'fix', title: `${many(off.length, 'letter does', 'letters do')} not sit on the lines`, detail: 'Letters look even when they share the same height and baseline.', chars: off, fix: 'Line them up' });
  const thick = uneven(p, outline);
  if (thick.size) out.push({ id: 'thickness', level: 'fix', title: `${many(thick.size, 'letter is', 'letters are')} thicker or thinner than the rest`, detail: `${quote([...thick.keys()])} stand out in a line of text.`, chars: [...thick.keys()], fix: 'Even them out' });
  const dirty = own(p).filter((g) => userMade(g) && specksIn(g).length && !isMark(g.char) && g.char !== '…').map((g) => g.char);
  if (dirty.length) out.push({ id: 'specks', level: 'fix', title: `Tiny specks in ${many(dirty.length, 'letter')}`, detail: 'Usually dust or stray ink from a scan.', chars: dirty, fix: 'Remove specks' });
  const half = own(p).filter((g) => unfinished(g).length).map((g) => g.char);
  if (half.length) out.push({ id: 'unfinished', level: 'fix', title: `Unfinished shapes in ${many(half.length, 'letter')}`, detail: 'A shape with only one or two points cannot be printed.', chars: half, fix: 'Remove them' });
  const busy = own(p).filter(heavy).map((g) => g.char);
  if (busy.length) out.push({ id: 'points', level: 'tip', title: `${many(busy.length, 'letter has', 'letters have')} a lot of points`, detail: 'Fewer points give smoother curves and a smaller font.', chars: busy, fix: 'Simplify' });
  const tight = p.order.filter((c) => isDrawn(p, c) && outline(c).warnings.includes('weight-limited'));
  if (tight.length) out.push({ id: 'tight', level: 'tip', title: `${many(tight.length, 'letter')} kept a little lighter`, detail: 'Full weight would have closed their holes.', chars: tight });
  return out;
}
/** Letters whose strokes stand out, with the weight change that would even them out. */
export function uneven(p: Project, outline: (c: string) => Outline): Map<string, number> {
  const by = new Map<string, { c: string; t: number }[]>(), out = new Map<string, number>();
  for (const g of own(p)) { const k = group(g.char); if (k) by.set(k, [...(by.get(k) ?? []), { c: g.char, t: outline(g.char).thickness }]); }
  for (const list of by.values()) {
    if (list.length < 4) continue;
    const m = median(list.map((x) => x.t));
    for (const x of list) if (userMade(p.glyphs[x.c]) && Math.abs(x.t - m) > Math.max(12, m * 0.24)) out.set(x.c, Math.round(m - x.t));
  }
  return out;
}
/** Applies a one-tap fix. "missing" needs ready-made letters and is handled by the caller. */
export function fixIssue(p: Project, id: IssueId, outline: (c: string) => Outline): Project {
  const glyphs = { ...p.glyphs }, each = (f: (g: Glyph) => Glyph) => { for (const g of own(p)) { const n = f(g); if (n !== g) glyphs[g.char] = n; } };
  const drop = (g: Glyph, bad: number[]) => (bad.length ? { ...g, contours: g.contours.filter((_, i) => !bad.includes(i)) } : g);
  if (id === 'lines') { const off = new Set(offLines(p)); each((g) => (off.has(g.char) ? { ...g, contours: alignToLines(g.contours, g.char, p.metrics) } : g)); }
  if (id === 'thickness') { const u = uneven(p, outline); each((g) => (u.has(g.char) ? { ...g, weight: Math.max(-60, Math.min(60, (g.weight ?? 0) + u.get(g.char)!)) } : g)); }
  if (id === 'specks') each((g) => (userMade(g) && !isMark(g.char) && g.char !== '…' ? drop(g, specksIn(g)) : g));
  if (id === 'unfinished') each((g) => drop(g, unfinished(g)));
  if (id === 'points') each((g) => (heavy(g) ? { ...g, contours: g.contours.map((c) => simplify(c, 3, (k) => flatten(k))) } : g));
  return { ...p, glyphs };
}
export const zoneChars = (p: Project) => own(p).filter((g) => zoneOf(g.char)).map((g) => g.char);
