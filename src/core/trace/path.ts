import type { Contour, Node, Pt } from '../model/types';

/** Reads SVG path data (M, L, H, V, C, S and Z, absolute or relative). Open paths are dropped unless `open` is set. */
export function parsePath(d: string, f: (p: Pt) => Pt, open = false): Contour[] {
  const t = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [], out: Contour[] = [];
  let i = 0, cmd = '', p: Pt = { x: 0, y: 0 }, start: Pt = p, nodes: Node[] = [], ctrl: Pt | null = null;
  const num = () => parseFloat(t[i++]), rel = () => cmd === cmd.toLowerCase();
  const pt = (): Pt => { const x = num(), y = num(); return rel() ? { x: p.x + x, y: p.y + y } : { x, y }; };
  const end = (closed: boolean) => {
    const a = nodes[0], b = nodes[nodes.length - 1];
    if (nodes.length > 2 && Math.hypot(a.x - b.x, a.y - b.y) < 0.05) { if (b.in) a.in = b.in; nodes.pop(); closed = true; }
    if (nodes.length > 1 || (open && nodes.length)) out.push({ nodes, closed: closed || !open });
    nodes = [];
  };
  while (i < t.length) {
    if (/[a-zA-Z]/.test(t[i])) cmd = t[i++];
    const c = cmd.toLowerCase();
    if (c === 'z') { end(true); p = start; if (i < t.length && !/[a-zA-Z]/.test(t[i])) break; continue; }
    if (c === 'm') { if (nodes.length) end(false); p = pt(); start = p; nodes = [f(p)]; cmd = cmd === 'm' ? 'l' : 'L'; ctrl = null; continue; }
    if (!nodes.length) nodes = [f(p)];
    if (c === 'l' || c === 'h' || c === 'v') {
      if (c === 'l') p = pt(); else { const v = num(); p = c === 'h' ? { x: rel() ? p.x + v : v, y: p.y } : { x: p.x, y: rel() ? p.y + v : v }; }
      nodes.push(f(p)); ctrl = null;
    } else if (c === 'c' || c === 's') {
      const a: Pt = c === 'c' ? pt() : ctrl ? { x: 2 * p.x - ctrl.x, y: 2 * p.y - ctrl.y } : p, b = pt(), e = pt();
      nodes[nodes.length - 1].out = f(a); nodes.push({ ...f(e), in: f(b) }); p = e; ctrl = b;
    } else throw new Error(`Unexpected path command ${cmd}`);
  }
  if (nodes.length) end(false);
  for (const c of out) markSmooth(c);
  return out;
}
export function markSmooth(c: Contour) {
  for (const n of c.nodes) if (n.in && n.out) {
    const a = { x: n.x - n.in.x, y: n.y - n.in.y }, b = { x: n.out.x - n.x, y: n.out.y - n.y }, l = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
    if (l && Math.abs(a.x * b.y - a.y * b.x) < 0.06 * l && a.x * b.x + a.y * b.y > 0) n.smooth = true;
  }
}
