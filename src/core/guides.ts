/** Guide lines: the heights that every font has, and the lines that the user adds. */
import type { Guide, Metrics, Project, Pt } from './model/types';

export type HeightKey = 'asc' | 'cap' | 'xh' | 'desc' | 'heb';
/** A height of the font. The baseline has no key: everything is measured from it, so it cannot move. */
export interface Height { name: string; y: number; key?: HeightKey }
export const heightsOf = (m: Metrics, hebrew: boolean): Height[] => {
  const low: Height[] = [{ name: 'Baseline', y: 0 }, { name: 'Descender', y: m.desc, key: 'desc' }];
  return hebrew ? [{ name: 'Hebrew letters', y: m.heb, key: 'heb' }, ...low] : [{ name: 'Ascender', y: m.asc, key: 'asc' }, { name: 'Capitals', y: m.cap, key: 'cap' }, { name: 'Small letters', y: m.xh, key: 'xh' }, ...low];
};
/** The user's lines that belong behind this letter. */
export const guidesOn = (p: Pick<Project, 'guides'>, char: string): Guide[] => (p.guides ?? []).filter((g) => !g.only || g.only === char);

/** How far each height can go, so the font keeps working. */
export function rangeOf(m: Metrics, key: HeightKey): [number, number] {
  if (key === 'xh') return [150, m.cap - 20];
  if (key === 'cap') return [m.xh + 20, 950];
  if (key === 'asc') return [m.xh + 20, 1050];
  return key === 'heb' ? [200, 950] : [-450, -40];
}
export const SLANT = 45;
const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, Math.round(v)));
export const REACH: [number, number] = [-2000, 3000];

const isHeight = (id: string): id is HeightKey => ['asc', 'cap', 'xh', 'desc', 'heb'].includes(id);
/** Changes a line. `id` is one of the font's heights or one of the user's lines. */
export function setGuide(p: Project, id: string, to: Partial<Omit<Guide, 'id' | 'kind'>>): Project {
  if (isHeight(id)) { const y = to.at === undefined ? p.metrics[id] : clamp(to.at, rangeOf(p.metrics, id)); return y === p.metrics[id] ? p : { ...p, metrics: { ...p.metrics, [id]: y } }; }
  const old = p.guides?.find((g) => g.id === id), g = old && { ...old, ...to };
  if (!old || !g) return p;
  g.at = clamp(g.at, REACH);
  if (g.slant !== undefined) g.slant = clamp(g.slant, [-SLANT, SLANT]);
  if (!g.slant) delete g.slant;
  if (!g.only) delete g.only;
  return JSON.stringify(g) === JSON.stringify(old) ? p : { ...p, guides: p.guides!.map((x) => (x.id === id ? g : x)) };
}
/** Adds a line where there is room for it. */
export function addGuide(p: Project, kind: Guide['kind'], at: number, taken: number[] = []): { p: Project; id: string } {
  const all = p.guides ?? [], step = kind === 'level' ? 40 : 60, busy = [...taken, ...all.filter((g) => g.kind === kind).map((g) => g.at)];
  let y = Math.round(at), n = 1, k = 1;
  while (y < REACH[1] && busy.some((b) => Math.abs(b - y) < step / 2)) y += step;
  while (all.some((g) => g.name === `Guide ${n}`)) n++;
  while (all.some((g) => g.id === `g${k}`)) k++;
  return { p: { ...p, guides: [...all, { id: `g${k}`, name: `Guide ${n}`, kind, at: clamp(y, REACH) }] }, id: `g${k}` };
}
export const removeGuide = (p: Project, id: string): Project => ({ ...p, guides: p.guides?.filter((g) => g.id !== id) });
/** Lines from a backup. Broken ones are left out. */
export function readGuides(list: any[]): Guide[] {
  const seen = new Set<string>();
  return list.slice(0, 200).flatMap((g): Guide[] => {
    if (!g || (g.kind !== 'level' && g.kind !== 'upright') || !Number.isFinite(g.at) || typeof g.id !== 'string' || isHeight(g.id) || seen.has(g.id)) return [];
    seen.add(g.id);
    return [{ id: g.id, name: typeof g.name === 'string' ? g.name.slice(0, 60) : '', kind: g.kind, at: clamp(g.at, REACH), ...(g.kind === 'upright' && Number.isFinite(g.slant) && g.slant ? { slant: clamp(g.slant, [-SLANT, SLANT]) } : {}), ...(typeof g.only === 'string' && [...g.only].length === 1 ? { only: g.only } : {}) }];
  });
}
const lean = (g: Guide) => Math.tan(((g.slant ?? 0) * Math.PI) / 180);
/** Where an upright line is at a height. */
export const guideX = (g: Guide, y: number) => g.at + y * lean(g);
/** Distance from a point to a line. */
export const guideDist = (g: Guide, p: Pt) => (g.kind === 'level' ? Math.abs(p.y - g.at) : Math.abs(p.x - guideX(g, p.y)) * Math.cos(((g.slant ?? 0) * Math.PI) / 180));
/** The place a line gets when the spot under the finger moves to `p`. */
export const guideAt = (g: Guide, p: Pt) => (g.kind === 'level' ? p.y : p.x - p.y * lean(g));

export interface Hit { x?: number; y?: number; /** The upright line that was met. */ guide?: string }
export interface SnapOptions { near: number; /** Half the thickness of a line, 0 for shapes. */ half: number; butt: boolean; heights: Height[]; guides: Guide[]; points: Pt[] }
/** Pulls a point onto guide lines and level with other points. A thick line can touch a guide with its middle or with either edge. */
export function snapPoint(p: Pt, o: SnapOptions): { p: Pt; hit: Hit | null } {
  const q = { ...p }, hit: Hit = {};
  let by = o.near, bx = o.near;
  const level = (at: number, line: number) => { const d = Math.abs(p.y - at); if (d < by) { by = d; q.y = at; hit.y = line; } };
  for (const { y } of o.heights) for (const t of o.half ? [y > 0 ? y - o.half : y + o.half, ...(o.butt ? [y] : [])] : [y]) level(t, y);
  for (const g of o.guides) if (g.kind === 'level') for (const t of o.half ? [g.at, g.at - o.half, g.at + o.half] : [g.at]) level(t, g.at);
  for (const n of o.points) { const d = Math.abs(p.x - n.x); if (d < bx) { bx = d; q.x = n.x; hit.x = n.x; } level(n.y, n.y); }
  // Upright lines come last: a slanted one is met at the height found above.
  for (const g of o.guides) if (g.kind === 'upright') {
    const c = Math.cos(((g.slant ?? 0) * Math.PI) / 180), x = guideX(g, q.y);
    for (const t of o.half ? [x, x - o.half / c, x + o.half / c] : [x]) { const d = Math.abs(p.x - t) * c; if (d < bx) { bx = d; q.x = t; delete hit.x; hit.guide = g.id; } }
  }
  return { p: q, hit: hit.x !== undefined || hit.y !== undefined || hit.guide ? hit : null };
}
