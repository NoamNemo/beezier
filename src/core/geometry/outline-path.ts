import type { Contour, Pt } from '../model/types';

/** SVG path data; y is flipped because screens count downwards. */
export function toSvgPath(cs: Contour[], flip = true): string {
  const f = (n: number) => String(Math.round(n * 10) / 10), pt = (p: Pt) => `${f(p.x)} ${f(flip ? -p.y : p.y)}`;
  return cs.map((c) => {
    if (!c.nodes.length) return '';
    let d = `M${pt(c.nodes[0])}`;
    const n = c.nodes.length;
    for (let i = 0; i < (c.closed ? n : n - 1); i++) {
      const a = c.nodes[i], b = c.nodes[(i + 1) % n];
      d += a.out || b.in ? `C${pt(a.out ?? a)} ${pt(b.in ?? b)} ${pt(b)}` : i === n - 1 ? '' : `L${pt(b)}`;
    }
    return d + (c.closed ? 'Z' : '');
  }).join('');
}
