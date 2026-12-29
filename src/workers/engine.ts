/** Everything that turns drawings into finished letters and fonts, off the main thread. */
import factory from 'clipper2-wasm/dist/es/clipper2z.js';
import wasmUrl from 'clipper2-wasm/dist/es/clipper2z.wasm?url';
import { checkFont, fixIssue, IssueId } from '../core/check';
import { cutLines } from '../core/edit';
import { buildFont, Format } from '../core/font/export';
import { knife } from '../core/geometry/boolean';
import { initClipper } from '../core/geometry/clip';
import { flatten, polyArea } from '../core/geometry/curve';
import { Kerner, makeKerner } from '../core/geometry/kerning';
import { computeOutline, shape, shapeOptions, toSvgPath } from '../core/geometry/outline';
import { layout, Line } from '../core/text';
import type { Contour, Outline, Project, Pt } from '../core/model/types';
import { serve } from './rpc';

export type Out = Outline & { d: string };
export interface TextResult { lines: Line[]; paths: Record<string, string>; asc: number; desc: number }
export type Patch = Partial<Project> & { removed?: string[] };

const ready = initClipper(factory as any, { locateFile: () => wasmUrl });
let p: Project | null = null, rev = 0, kerner: Kerner | null = null, wanted: string[] = [], busy = false;
const outs = new Map<string, Outline>();
/** Outlines already sent to the page. */
const sent = new Set<string>();

const outline = (c: string): Outline => {
  let o = outs.get(c);
  if (!o) outs.set(c, (o = computeOutline(p!, c)));
  return o;
};
function apply(patch: Patch, full: boolean) {
  const old = full ? null : p;
  if (full || !p) { p = patch as Project; outs.clear(); sent.clear(); }
  else {
    const { removed, glyphs, ...rest } = patch;
    const next = { ...p, ...rest, glyphs: glyphs ? { ...p.glyphs, ...glyphs } : p.glyphs };
    for (const c of removed ?? []) delete next.glyphs[c];
    if (rest.style || rest.metrics) { outs.clear(); sent.clear(); }
    else if (glyphs) {
      const dirty = new Set([...Object.keys(glyphs), ...(removed ?? [])]);
      for (const g of Object.values(next.glyphs)) if (g.components?.some((k) => dirty.has(k.char))) dirty.add(g.char);
      for (const c of dirty) { outs.delete(c); sent.delete(c); }
    }
    p = next;
  }
  if (!old || old !== p) kerner = null;
}
async function pump() {
  if (busy || !p) return;
  busy = true;
  await ready;
  for (;;) {
    const items: Record<string, Out> = {}, end = performance.now() + 14, r = rev;
    let n = 0;
    for (const c of wanted) {
      if (sent.has(c)) continue;
      const o = outline(c);
      items[c] = { ...o, d: toSvgPath(o.contours) }; sent.add(c); n++;
      if (performance.now() > end) break;
    }
    if (!n) break;
    (self as unknown as Worker).postMessage({ t: 'outs', rev: r, items });
    // Let newer edits in between batches.
    await new Promise((ok) => setTimeout(ok, 0));
  }
  busy = false;
}
self.addEventListener('message', (e: MessageEvent) => {
  const d = e.data;
  if (d.t === 'sync') { rev = d.rev; apply(d.patch, d.full); if (d.want) wanted = d.want; void pump(); }
  if (d.t === 'want') { wanted = d.want; void pump(); }
});
const need = () => { if (!p) throw new Error('No font is open.'); return p; };
serve({
  text(text: string, max: number): TextResult {
    const q = need(), paths: Record<string, string> = {};
    kerner ??= makeKerner(q, outline);
    const lines = layout(text, max, (c) => outline(c).advance, (a, b) => kerner!.get(a, b));
    for (const l of lines) for (const g of l.glyphs) paths[g.char] ??= toSvgPath(outline(g.char).contours);
    return { lines, paths, asc: q.metrics.asc, desc: q.metrics.desc };
  },
  async font(format: Format) {
    const f = buildFont(need(), format === 'woff2' ? 'ttf' : format, outline);
    return format === 'woff2' ? { ...f, data: await (await import('../core/font/woff2')).toWoff2(f.data) } : f;
  },
  check: () => checkFont(need(), outline),
  /** Returns only the letters that changed. */
  fix(id: IssueId) { const q = need(), n = fixIssue(q, id, outline); return Object.fromEntries(Object.entries(n.glyphs).filter(([c, g]) => g !== q.glyphs[c])); },
  async open(buf: ArrayBuffer, name: string): Promise<Project> {
    const { importFont } = await import('../core/font/import');
    if (new DataView(buf).getUint32(0) === 0x774f4632) buf = (await (await import('../core/font/woff2')).fromWoff2(new Uint8Array(buf))).buffer as ArrayBuffer;
    return importFont(buf, name);
  },
  /** Makes the current weight and roundness part of the drawings themselves. */
  bake() {
    const q = need();
    return Object.fromEntries(Object.values(q.glyphs).filter((g) => g.contours.length && !g.components).map((g) => [g.char, shape(g.contours, shapeOptions(q, g)).contours.map((c): Contour => ({ ...c, mode: polyArea(flatten(c)) > 0 ? 'solid' : 'hole' }))]));
  },
  /** Turns lines into filled shapes, or melts overlapping shapes into one. */
  expand(cs: Contour[]): Contour[] {
    return shape(cs, { weight: 0, round: 0, roundOuter: true, roundInner: true, keepHeight: false }).contours.map((c) => ({ ...c, mode: polyArea(flatten(c)) > 0 ? 'solid' : 'hole' }));
  },
  cut: (cs: Contour[], a: Pt, b: Pt) => cutLines(knife(cs, a, b), a, b),
  async pdf(o: any) { return { data: await (await import('../core/template/pdf')).templatePdf(o) }; },
}, ready);
