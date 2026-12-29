import { parse } from 'opentype.js';
import { contoursBounds, flatten, polyArea } from '../geometry/curve';
import { mergeOverlaps } from '../geometry/boolean';
import { setsIn } from '../charsets';
import { newProject, emptyGlyph, withSets } from '../model/project';
import { markSmooth } from '../trace/path';
import type { Contour, Node, Project, Pt } from '../model/types';

/** Turns an OTF/TTF/WOFF file into an editable project. */
export function importFont(buf: ArrayBuffer, fileName: string): Project {
  let font: any;
  try { font = parse(buf); } catch { throw new Error('This font file could not be read. Try the OTF or TTF version of the font.'); }
  const nm = (k: string) => { try { return font.getEnglishName(k) as string | undefined; } catch { return undefined; } };
  const p = newProject(nm('preferredFamily') || nm('fontFamily') || fileName.replace(/\.\w+$/, '')), k = p.metrics.upm / font.unitsPerEm;
  const os2 = font.tables.os2 ?? {};
  const size = (v: unknown, d: number) => (typeof v === 'number' && v > 0 ? Math.round(v * k) : d);
  p.metrics = { upm: 1000, asc: size(font.charToGlyph('b').getMetrics?.().yMax, 740), cap: size(os2.sCapHeight, 700), xh: size(os2.sxHeight, 500), desc: -size(-font.descender, 220), heb: size(font.charToGlyph('ה').getMetrics?.().yMax, 600) };
  p.meta.designer = nm('designer') ?? '';
  p.sources.file = { name: p.meta.family, copyright: nm('copyright') ?? '', license: nm('license') || nm('licenseURL') || 'See the licence of the original font.' };
  let n = 0;
  for (let i = 0; i < font.glyphs.length && n < 900; i++) {
    const g = font.glyphs.get(i);
    for (const u of g.unicodes?.length ? g.unicodes : g.unicode ? [g.unicode] : []) {
      const c = String.fromCodePoint(u);
      if (u === 32) { p.style.space = Math.round(g.advanceWidth * k); continue; }
      if (u < 33 || u === 160 || (u > 126 && u < 161)) continue;
      const contours = mergeOverlaps(fromCommands(g.path.commands, (q) => ({ x: q.x * k, y: q.y * k })));
      if (!contours.length) continue;
      const b = contoursBounds(contours)!;
      p.glyphs[c] = { ...emptyGlyph(c), components: undefined, from: 'file', contours, spacing: { l: b.x0, r: Math.round(g.advanceWidth * k) - b.x1 } };
      if (!p.order.includes(c)) p.order.push(c);
      n++;
    }
  }
  if (!n) throw new Error('No letters were found in this font file.');
  // Spacing in the font already includes its designer's choices.
  p.style.autoKern = false;
  const sets = setsIn(Object.values(p.glyphs).filter((g) => g.contours.length).map((g) => g.char));
  return sets.length ? withSets(p, sets) : p;
}
export function fromCommands(cmds: any[], f: (p: Pt) => Pt): Contour[] {
  const out: Contour[] = [];
  let nodes: Node[] = [];
  const end = () => {
    if (nodes.length > 1) {
      const a = nodes[0], b = nodes[nodes.length - 1];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 0.01) { if (b.in) a.in = b.in; nodes.pop(); }
    }
    if (nodes.length > 1) out.push({ nodes, closed: true });
    nodes = [];
  };
  for (const c of cmds) {
    const last = nodes[nodes.length - 1];
    if (c.type === 'M') { end(); nodes = [f(c)]; }
    else if (c.type === 'L') nodes.push(f(c));
    else if (c.type === 'C') { last.out = f({ x: c.x1, y: c.y1 }); nodes.push({ ...f(c), in: f({ x: c.x2, y: c.y2 }) }); }
    else if (c.type === 'Q') {
      const q = f({ x: c.x1, y: c.y1 }), e = f(c);
      last.out = { x: last.x + (2 / 3) * (q.x - last.x), y: last.y + (2 / 3) * (q.y - last.y) };
      nodes.push({ ...e, in: { x: e.x + (2 / 3) * (q.x - e.x), y: e.y + (2 / 3) * (q.y - e.y) } });
    } else if (c.type === 'Z') end();
  }
  end();
  out.forEach(markSmooth);
  if (out.length < 2) return out;
  // Font files encode holes by direction: same direction as the biggest shape = solid.
  const area = out.map((c) => polyArea(flatten(c, 60, 0.4))), big = area.reduce((m, a) => (Math.abs(a) > Math.abs(m) ? a : m), 0);
  return out.map((c, i) => ({ ...c, mode: Math.sign(area[i]) === Math.sign(big) ? 'solid' : 'hole' }));
}
