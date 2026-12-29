import { readFileSync } from 'node:fs';
import type { StarterFile } from '../src/core/model/starters';
import { newProject } from '../src/core/model/project';
import { ALL_SETS } from '../src/core/charsets';
import { computeOutline } from '../src/core/geometry/outline';

export const IDS = ['heebo', 'rubik', 'frank', 'secular', 'amatic', 'line'];
export const starter = (id: string): StarterFile => JSON.parse(readFileSync(new URL(`../public/starters/${id}.json`, import.meta.url), 'utf8'));
/** A font with all alphabets. */
export const full = (id: string, name = 'T') => newProject(name, starter(id), 'round', ALL_SETS);
/** Finished outlines of a starter, with x = 0 at the left edge of the ink. */
export function inked(id: string, style = {}) {
  const p = full(id);
  Object.assign(p.style, style);
  return (c: string) => { const o = computeOutline(p, c); if (!o.bounds) return null; const dx = -o.bounds.x0; return { contours: o.contours.map((k) => ({ ...k, nodes: k.nodes.map((n) => ({ ...n, x: n.x + dx, in: n.in && { x: n.in.x + dx, y: n.in.y }, out: n.out && { x: n.out.x + dx, y: n.out.y } })) })), width: o.bounds.x1 - o.bounds.x0 }; };
}
