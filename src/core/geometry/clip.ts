import type { Cap, Pt } from '../model/types';

let C: any;
/** Clipper2 is loaded once; `init` takes loader options such as wasmBinary or locateFile. */
export async function initClipper(factory: (o?: any) => Promise<any>, opts?: any) { C ??= await factory(opts); }

function toD(polys: Pt[][]) {
  const ps = new C.PathsD();
  for (const p of polys) {
    const m = C.MakePathD(p.flatMap((q) => [q.x, q.y]));
    ps.push_back(m); m.delete();
  }
  return ps;
}
function fromD(ps: any): Pt[][] {
  const out: Pt[][] = [];
  for (let i = 0; i < ps.size(); i++) {
    const p = ps.get(i), q: Pt[] = [];
    for (let j = 0; j < p.size(); j++) { const a = p.get(j); q.push({ x: a.x, y: a.y }); a.delete?.(); }
    p.delete();
    if (q.length > 2) out.push(q);
  }
  ps.delete();
  return out;
}
export function union(polys: Pt[][]): Pt[][] {
  if (!polys.length) return [];
  const a = toD(polys), r = C.UnionSelfD(a, C.FillRule.NonZero, 3);
  a.delete();
  return fromD(r);
}
export function difference(polys: Pt[][], holes: Pt[][]): Pt[][] {
  if (!holes.length || !polys.length) return polys;
  const a = toD(polys), b = toD(holes), r = C.DifferenceD(a, b, C.FillRule.NonZero, 3);
  a.delete(); b.delete();
  return fromD(r);
}
/** Grows (d > 0) or shrinks a clean polygon set; corners stay sharp. */
export function offset(polys: Pt[][], d: number): Pt[][] {
  if (!polys.length || !d) return polys;
  const a = toD(polys), r = C.InflatePathsD(a, d, C.JoinType.Miter, C.EndType.Polygon, 5, 3, 0);
  a.delete();
  return fromD(r);
}
/** Number of outer shapes and holes after an offset, without copying the result back. */
export function offsetTopology(polys: Pt[][], d: number): string {
  const a = toD(polys), r = C.InflatePathsD(a, d, C.JoinType.Miter, C.EndType.Polygon, 5, 3, 0), n = r.size();
  let outer = 0;
  for (let i = 0; i < n; i++) { const q = r.get(i); if (C.IsPositiveD(q)) outer++; q.delete(); }
  a.delete(); r.delete();
  return `${outer}/${n - outer}`;
}
export function intersect(polys: Pt[][], clip: Pt[][]): Pt[][] {
  if (!polys.length) return polys;
  const a = toD(polys), b = toD(clip), r = C.IntersectD(a, b, C.FillRule.NonZero, 3);
  a.delete(); b.delete();
  return fromD(r);
}
export const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};
export interface PenLine { line: Pt[]; closed: boolean; width: number; cap: Cap }
/** Outline of a centre line. `others` are the letter's other strokes: ends that land on one are not extended past it. */
export function strokePoly(s: PenLine, others: PenLine[] = []): Pt[][] {
  const r = s.width / 2, round = s.cap === 'round';
  let line = s.line, band: [number, number] | null = null;
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
  const total = along[along.length - 1], isDot = total < 3;
  if (s.cap === 'flat' && !isDot) {
    const ys = line.map((p) => p.y);
    band = [Math.min(...ys) - r, Math.max(...ys) + r];
    if (!s.closed) {
      let slanted = false;
      const extend = (p: Pt, q: Pt): Pt => {
        const l = Math.hypot(p.x - q.x, p.y - q.y) || 1, tx = (p.x - q.x) / l, ty = (p.y - q.y) / l;
        if (lands(p)) return p;
        const atEdge = p.y < band![0] + r + 12 || p.y > band![1] - r - 12, steep = Math.abs(ty);
        let e = r;
        if (steep > 0.05 && steep < 0.999) {
          if (!atEdge) e = r * 0.3; // a curve end inside the letter
          else if (steep > 0.6) e = (r * (1 + Math.abs(tx))) / steep + 1; // cut flat on the guide line
          else slanted = true; // shallow diagonals (< >) look better with a plain square end
        }
        return { x: p.x + tx * e, y: p.y + ty * e };
      };
      /** True when an end sits on another stroke, or on a distant part of its own. */
      const lands = (p: Pt) => {
        for (const o of [s, ...others]) for (let i = 0; i < o.line.length - (o.closed ? 0 : 1); i++) {
          const a = o.line[i], b = o.line[(i + 1) % o.line.length];
          if (o === s) { if (Math.min(along[i], total - along[i], Math.abs(total - along[i + 1]), along[i + 1]) < s.width * 1.5) continue; }
          if (segDist(p, a, b) < (o.width / 2) * 0.9) return true;
        }
        return false;
      };
      const n = line.length;
      line = [extend(line[0], line[1]), ...line.slice(1, n - 1), extend(line[n - 1], line[n - 2])];
      if (slanted) band = null;
    }
  }
  const a = toD([line]), J = C.JoinType, E = C.EndType;
  const end = s.closed ? E.Joined : round ? E.Round : isDot && s.cap === 'flat' ? E.Square : E.Butt;
  const out = fromD(C.InflatePathsD(a, r, round ? J.Round : J.Miter, end, band ? 12 : 3, 3, Math.max(0.002, r * 0.0009)));
  a.delete();
  return band ? intersect(out, [[{ x: -9999, y: band[0] }, { x: 9999, y: band[0] }, { x: 9999, y: band[1] }, { x: -9999, y: band[1] }]]) : out;
}

