import paper from 'paper/dist/paper-core';
import type { Contour, Pt } from '../model/types';
import { fromSegments, Cubic, flatten, polyArea } from './curve';

const scope = new paper.PaperScope();
scope.setup(new paper.Size(1, 1));
type Item = paper.Path | paper.CompoundPath;
const O = { insert: false };

export function toPath(c: Contour): paper.Path {
  scope.activate();
  const p = new paper.Path({ insert: false, closed: c.closed });
  p.addSegments(c.nodes.map((n) => new paper.Segment(
    new paper.Point(n.x, n.y),
    n.in ? new paper.Point(n.in.x - n.x, n.in.y - n.y) : undefined,
    n.out ? new paper.Point(n.out.x - n.x, n.out.y - n.y) : undefined)));
  return p;
}
export function fromItem(it: Item | null): Contour[] {
  if (!it) return [];
  const paths = (it instanceof paper.CompoundPath ? it.children : [it]) as paper.Path[];
  return paths.filter((p) => p.segments.length > 1 && Math.abs(p.area) > 1).map((p) => {
    const segs = p.curves.map((k): Cubic => [k.point1, add(k.point1, k.handle1), add(k.point2, k.handle2), k.point2].map((q) => ({ x: q.x, y: q.y })) as Cubic);
    return fromSegments(segs.filter((s) => Math.hypot(s[0].x - s[3].x, s[0].y - s[3].y) > 0.05 || Math.hypot(s[0].x - s[1].x, s[0].y - s[1].y) > 0.05), true);
  });
}
const add = (a: paper.Point, b: paper.Point): Pt => ({ x: a.x + b.x, y: a.y + b.y });

/** Decides which filled shapes are solid and which are holes. */
export function resolveModes(cs: Contour[]): ('solid' | 'hole')[] {
  const paths = cs.map(toPath), area = paths.map((p) => Math.abs(p.area));
  const order = cs.map((_, i) => i).sort((a, b) => area[b] - area[a]);
  const out: ('solid' | 'hole')[] = [];
  order.forEach((i, k) => {
    if (cs[i].mode === 'solid' || cs[i].mode === 'hole') { out[i] = cs[i].mode; return; }
    let r: 'solid' | 'hole' = 'solid';
    // The smallest shape that fully surrounds this one decides.
    for (let j = k - 1; j >= 0; j--) {
      const o = order[j];
      if (paths[o].bounds.contains(paths[i].bounds) && paths[o].contains(paths[i].firstSegment.point) && !paths[o].getCrossings(paths[i]).length) {
        r = out[o] === 'solid' ? 'hole' : 'solid';
        break;
      }
    }
    out[i] = r;
  });
  return out;
}
/** Merges filled shapes into clean, non-overlapping outlines: outer shapes run counter-clockwise, holes clockwise. */
export function resolveFills(cs: Contour[]): Contour[] {
  const use = cs.filter((c) => c.closed && c.nodes.length > 1);
  if (!use.length) return [];
  const modes = resolveModes(use), items = use.map((c, i) => ({ p: toPath(c), solid: modes[i] === 'solid' }));
  items.sort((a, b) => Math.abs(b.p.area) - Math.abs(a.p.area));
  let acc: Item | null = null;
  for (const { p, solid } of items) {
    // unite() with nothing resolves self-crossings.
    const clean = (p as any).unite(undefined, O) as Item;
    if (!acc) { if (solid) acc = clean; continue; }
    acc = (solid ? acc.unite(clean, O) : acc.subtract(clean, O)) as Item;
  }
  if (!acc) return [];
  (acc as any).reorient(true, true);
  const out = fromItem(acc), outer = Math.sign(largest(out));
  return outer < 0 ? out.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, in: n.out, out: n.in })).reverse() })) : out;
}
/** Fonts are often assembled from overlapping parts. Returns one clean outline, or the original when nothing overlaps. */
export function mergeOverlaps(cs: Contour[]): Contour[] {
  if (!cs.length || cs.some((c) => c.stroke || !c.closed)) return cs;
  const size = (c: Contour) => polyArea(flatten(c, 40, 0.1)), sum = (k: Contour[]) => k.reduce((a, c) => a + (c.mode === 'hole' ? -1 : 1) * Math.abs(size(c)), 0);
  let out: Contour[];
  try { out = resolveFills(cs); } catch { return cs; }
  // Slivers can remain where two parts nearly share a side.
  out = out.filter((c) => Math.abs(size(c)) > 12).map((c) => ({ ...c, mode: size(c) > 0 ? 'solid' as const : 'hole' as const }));
  return out.length && Math.abs(sum(out) - sum(cs)) > 25 ? out : cs;
}
function largest(cs: Contour[]) {
  let a = 0;
  for (const c of cs) { const s = toPath(c).area; if (Math.abs(s) > Math.abs(a)) a = s; }
  return a;
}
/** Cuts filled shapes along a line. */
export function knife(cs: Contour[], a: Pt, b: Pt): Contour[] {
  const out: Contour[] = [];
  for (const c of cs) {
    if (!c.closed || c.stroke) { out.push(c); continue; }
    const p = toPath(c), l = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = 5000 / l;
    const line = new paper.Path.Line({ from: [a.x, a.y], to: [b.x, b.y], insert: false });
    if (p.getIntersections(line).length < 2) { out.push(c); continue; }
    const d = { x: (b.x - a.x) * k, y: (b.y - a.y) * k }, n = { x: -d.y, y: d.x };
    const s = { x: a.x - d.x, y: a.y - d.y }, e = { x: b.x + d.x, y: b.y + d.y };
    const half = new paper.Path({ insert: false, closed: true, segments: [[s.x, s.y], [e.x, e.y], [e.x + n.x, e.y + n.y], [s.x + n.x, s.y + n.y]] });
    out.push(...[...fromItem(p.intersect(half, O) as Item), ...fromItem(p.subtract(half, O) as Item)].map((x) => ({ ...x, mode: c.mode })));
  }
  return out;
}
