import { ALL_SETS, ALPHABETS, alphabets, charsOf, decompose, DEFAULT_SETS, SetId, setsIn } from '../charsets';
import { StarterFile, starterGlyph } from './starters';
import { transform } from '../geometry/curve';
import { readGuides } from '../guides';
import { BASE_SPACING } from './metrics';
import type { Cap, Glyph, Metrics, Project, Source, Style } from './types';

export const DEFAULT_METRICS: Metrics = { upm: 1000, asc: 740, cap: 700, xh: 500, desc: -220, heb: 600 };
export const DEFAULT_STYLE: Style = { weight: 0, round: 0, roundOuter: true, roundInner: true, keepHeight: true, spacing: BASE_SPACING, autoKern: true, space: 250 };
const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));

export function emptyGlyph(char: string): Glyph {
  const comps = decompose(char);
  return comps ? { char, contours: [], components: comps } : { char, contours: [] };
}
export function newProject(family: string, starter: StarterFile | null = null, cap: Cap = 'round', want: SetId[] = DEFAULT_SETS): Project {
  const glyphs: Project['glyphs'] = {}, sets = alphabets(want), order = charsOf(sets);
  for (const c of order) {
    glyphs[c] = emptyGlyph(c);
    if (starter && !glyphs[c].components) Object.assign(glyphs[c], starterGlyph(starter, c, cap));
  }
  return {
    format: 1, id: uid(), updated: Date.now(),
    meta: { family, style: 'Regular', designer: '', license: 'OFL', licenseText: '', version: '1.000' },
    metrics: { ...(starter?.metrics ?? DEFAULT_METRICS) }, style: { ...DEFAULT_STYLE, ...(starter ? { space: starter.space } : {}) }, sets, order, glyphs, parked: {}, sources: starter ? { [starter.id]: { name: starter.name, copyright: starter.copyright } } : {}, kerning: {}, customPages: [],
  };
}
/** Gives the font other alphabets. Drawings that leave are kept aside and come back with their alphabet. */
export function withSets(p: Project, want: Iterable<string>): Project {
  const sets = alphabets(want), before = new Set(charsOf(p.sets)), order = charsOf(sets), has = new Set(order), glyphs: Project['glyphs'] = {}, parked = { ...p.parked };
  if (!sets.length) return p;
  const keep = (c: string) => { if (!has.has(c)) { has.add(c); order.push(c); } };
  // The user's own characters stay, together with the letters they are built from.
  for (const c of p.order) if (!before.has(c) && !has.has(c)) { p.glyphs[c].components?.forEach((k) => keep(k.char)); keep(c); }
  for (const c of order) { glyphs[c] = p.glyphs[c] ?? parked[c] ?? emptyGlyph(c); delete parked[c]; }
  for (const [c, g] of Object.entries(p.glyphs)) if (!glyphs[c] && g.contours.length) parked[c] = g;
  return { ...p, sets, order, glyphs, parked };
}
/** Adds single characters, with the letter and accent that an accented one is built from. */
export function addChars(p: Project, chars: string[]): Project {
  const glyphs = { ...p.glyphs }, parked = { ...p.parked }, order = [...p.order];
  const add = (c: string) => {
    if (glyphs[c]) return;
    glyphs[c] = parked[c] ?? emptyGlyph(c); delete parked[c];
    glyphs[c].components?.forEach((k) => add(k.char));
    order.push(c);
  };
  chars.forEach(add);
  return order.length === p.order.length ? p : { ...p, glyphs, parked, order };
}
/** Projects from before alphabets were separate had them all. Keeps the ones that were used. */
export function upgrade(p: Project): Project {
  const q = { ...p, sources: p.sources ?? {}, parked: p.parked ?? {} };
  if (q.sets?.length) return q;
  const used = setsIn(Object.values(q.glyphs).filter((g) => g.contours.length).map((g) => g.char));
  return withSets({ ...q, sets: ALL_SETS }, used.length ? used : DEFAULT_SETS);
}
export const duplicateProject = (p: Project): Project => ({ ...structuredClone(p), id: uid(), updated: Date.now(), meta: { ...p.meta, family: `${p.meta.family} copy` } });
export function isDrawn(p: Project, c: string, seen = 0): boolean {
  const g = p.glyphs[c];
  if (!g || seen > 3) return false;
  if (g.contours.length) return true;
  return !!g.components?.length && g.components.every((k) => isDrawn(p, k.char, seen + 1));
}
/** The fonts whose letters are still in use here. */
export function creditsOf(p: Project): Source[] {
  const used = new Set(Object.values(p.glyphs).flatMap((g) => (g.from && g.contours.length ? [g.from] : [])));
  return Object.entries(p.sources).flatMap(([k, s]) => (used.has(k) ? [s] : []));
}
/** Copies ready-made letters into a project and records where they came from. */
export function addStarter(p: Project, f: StarterFile, chars: string[], cap: Cap = 'round'): Project {
  const glyphs = { ...p.glyphs }, scale = p.metrics.cap / f.metrics.cap;
  for (const c of chars) {
    if (!glyphs[c] || glyphs[c].components) continue;
    const g = starterGlyph(f, c, cap);
    if (!g.contours) continue;
    const contours = Math.abs(scale - 1) < 0.02 ? g.contours : transform(g.contours, scale, 0, 0, scale, 0, 0);
    glyphs[c] = { ...glyphs[c], contours, from: f.id, spacing: undefined, weight: undefined, round: undefined };
  }
  return { ...p, glyphs, sources: { ...p.sources, [f.id]: { name: f.name, copyright: f.copyright } } };
}
/** Validates and repairs a project loaded from a file, so a damaged file fails loudly instead of later. */
export function parseProject(json: string): Project {
  let o: any;
  try { o = JSON.parse(json); } catch { throw new Error('This file is not a Beezier project.'); }
  if (!o || o.format !== 1 || typeof o.glyphs !== 'object' || !Array.isArray(o.order)) throw new Error('This file is not a Beezier project.');
  const base = newProject('Untitled');
  const ok = (p: any) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const clean = (list: any) => { const glyphs: Project['glyphs'] = {}; for (const [c, g] of Object.entries<any>(list ?? {})) {
    if ([...c].length !== 1 || !g || !Array.isArray(g.contours)) continue;
    const contours = g.contours.filter((k: any) => Array.isArray(k?.nodes) && k.nodes.length && k.nodes.every((n: any) => ok(n) && (!n.in || ok(n.in)) && (!n.out || ok(n.out))));
    glyphs[c] = { ...g, char: c, contours, image: typeof g.image?.src === 'string' && g.image.src.startsWith('data:image/') ? g.image : undefined };
  } return glyphs; };
  const glyphs = clean(o.glyphs), parked = clean(o.parked), sets = Array.isArray(o.sets) ? alphabets(o.sets.filter((x: any) => ALPHABETS.some((a) => a.id === x))) : [];
  const nums = <T extends object>(d: T, s: any): T => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof s?.[k] === typeof v && (typeof v !== 'number' || Number.isFinite(s[k])) ? s[k] : v])) as T;
  const p: Project = {
    ...base, sets, parked, id: typeof o.id === 'string' ? o.id : base.id, updated: Date.now(),
    meta: nums(base.meta, o.meta), metrics: nums(base.metrics, o.metrics), style: nums(base.style, o.style),
    order: [...new Set<string>([...o.order.filter((c: any) => glyphs[c]), ...Object.keys(glyphs)])], glyphs,
    sources: Object.fromEntries(Object.entries<any>(o.sources ?? {}).filter(([, s]) => typeof s?.name === 'string' && typeof s.copyright === 'string').map(([k, s]) => [k, { name: s.name, copyright: s.copyright, ...(typeof s.license === 'string' ? { license: s.license } : {}) }])),
    kerning: Object.fromEntries(Object.entries<any>(o.kerning ?? {}).filter(([k, v]) => [...k].length === 2 && Number.isFinite(v))),
    customPages: Array.isArray(o.customPages) ? o.customPages.filter(Array.isArray) : [],
    ...(Array.isArray(o.guides) ? { guides: readGuides(o.guides) } : {}), ...(typeof o.preview === 'string' && o.preview.trim() ? { preview: o.preview.slice(0, 2000) } : {}),
  };
  // Also puts back characters that a damaged file has lost.
  return sets.length ? withSets(p, sets) : upgrade(p);
}
