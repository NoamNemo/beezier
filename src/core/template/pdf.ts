import { PDFDocument, PDFPage, rgb } from 'pdf-lib';
import { describe } from '../charsets';
import { StarterFile, starterContours } from '../model/starters';
import { contoursBounds, transform } from '../geometry/curve';
import { computeOutline, shape, toSvgPath } from '../geometry/outline';
import { DEFAULT_METRICS, newProject } from '../model/project';
import { alignToLines } from '../trace/align';
import { BOX_TOP, cell, FRAME, MARKERS, pageChars, Paper, PAPER, UNITS_PER_MM } from './layout';
import { markerGrid } from './markers';

const MM = 72 / 25.4, guide = rgb(0.72, 0.88, 0.96), faint = rgb(0.87, 0.94, 0.985), box = rgb(0.86, 0.87, 0.9), ink = rgb(0.25, 0.28, 0.36), black = rgb(0, 0, 0);
export interface TemplateOptions {
  pages: number[]; custom: string[][]; paper: Paper;
  /** What the pages are for, printed at the top. */
  title: string;
  /** Open source font for all printed text. */
  labels: StarterFile;
  /** Prints pale letters of this font inside the boxes, to write over. */
  ghost?: StarterFile | null;
}
export async function templatePdf({ pages, custom, paper, title, labels, ghost }: TemplateOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), write = { plain: writer(labels, 0), bold: writer(labels, 34) };
  doc.setTitle(`Beezier template: ${title}`);
  doc.setCreator('Beezier');
  pages.forEach((n, i) => drawPage(doc.addPage([PAPER[paper][0] * MM, PAPER[paper][1] * MM]), n, pageChars(n, custom) ?? [], title, `Page ${i + 1} of ${pages.length}`, write, labels, ghost ?? null));
  return doc.save();
}
type Write = (pg: PDFPage, text: string, x: number, y: number, size: number, color: ReturnType<typeof rgb>) => void;
/** Prints text with the letters of a ready-made alphabet, one path per line, so no other font is needed. */
function writer(f: StarterFile, weight: number): Write {
  const p = newProject('', f), known = new Map<string, ReturnType<typeof computeOutline>>();
  p.style.weight = weight;
  return (pg, text, x, y, size, color) => {
    let at = 0;
    const cs = [...text].flatMap((c) => { let o = known.get(c); if (!o) known.set(c, (o = computeOutline(p, c))); const r = transform(o.contours, 1, 0, 0, 1, at, 0); at += o.advance; return r; });
    if (cs.length) pg.drawSvgPath(toSvgPath(cs), { x, y, scale: size / 1000, color });
  };
}
function drawPage(pg: PDFPage, n: number, chars: string[], title: string, count: string, write: { plain: Write; bold: Write }, labels: StarterFile, ghost: StarterFile | null) {
  const { width, height } = pg.getSize(), ox = (width / MM - FRAME.w) / 2, oy = (height / MM - FRAME.h) / 2;
  const X = (x: number) => (ox + x) * MM, Y = (y: number) => height - (oy + y) * MM;
  const rect = (x: number, y: number, w: number, h: number, o: object) => pg.drawRectangle({ x: X(x), y: Y(y + h), width: w * MM, height: h * MM, ...o });
  MARKERS.forEach((m, k) => {
    const g = markerGrid(n * 4 + k), s = m.w / g.length;
    // One black square with white cells on top prints without hairline gaps.
    rect(m.x, m.y, m.w, m.h, { color: black });
    g.forEach((row, y) => row.forEach((b, x) => { if (!b) rect(m.x + x * s, m.y + y * s, s, s, { color: rgb(1, 1, 1) }); }));
  });
  write.bold(pg, `Beezier template: ${title}`, X(17), Y(5), 12, ink);
  write.plain(pg, 'Write each letter on the blue lines with a dark pen (a felt-tip works best).', X(17), Y(9.2), 8, ink);
  write.plain(pg, 'Leave a box empty to skip it. Keep the four corner squares clean and visible.', X(17), Y(12.7), 8, ink);
  write.bold(pg, count, X(17), Y(FRAME.h - 7), 9, ink);
  write.plain(pg, 'Scan it or take a photo from straight above in good light, then open it in Beezier.', X(17), Y(FRAME.h - 3), 8, ink);
  const m = DEFAULT_METRICS;
  chars.forEach((c, i) => {
    const { label, box: b } = cell(i), hebrew = /[\u0590-\u05ff]/.test(c);
    rect(b.x, b.y, b.w, b.h, { borderColor: box, borderWidth: 0.5 });
    if (ghost) drawGhost(pg, c, ghost, X(b.x + b.w / 2), Y(b.y + BOX_TOP / UNITS_PER_MM), b.w);
    for (const [u, solid] of [[0, true], [hebrew ? 600 : m.xh, false], ...(hebrew ? [] : [[m.cap, false]]), [m.desc, false]] as [number, boolean][]) {
      const y = Y(b.y + (BOX_TOP - u) / UNITS_PER_MM);
      pg.drawLine({ start: { x: X(b.x + 1), y }, end: { x: X(b.x + b.w - 1), y }, thickness: solid ? 0.7 : 0.45, color: guide, dashArray: solid ? undefined : [2, 2] });
    }
    drawLabel(pg, c, X(label.x), Y(label.y + label.h - 1.3), X(b.x + b.w), write.plain, labels);
  });
}
const PLAIN = { weight: 0, round: 0, roundOuter: true, roundInner: true, keepHeight: false };
/** Pale enough to vanish when the page is read, but clear enough to follow with a pen. */
function drawGhost(pg: PDFPage, c: string, f: StarterFile, x: number, y: number, room: number) {
  const cs = alignToLines(shape(starterContours(f, c), PLAIN).contours, c, DEFAULT_METRICS), b = contoursBounds(cs);
  if (!b) return;
  const k = MM / UNITS_PER_MM, fit = Math.min(1, ((room - 3) * UNITS_PER_MM) / Math.max(1, b.x1 - b.x0));
  pg.drawSvgPath(toSvgPath(cs), { x: x - ((b.x0 + b.x1) / 2) * k * fit, y, scale: k * fit, color: faint });
}
function drawLabel(pg: PDFPage, c: string, x: number, y: number, right: number, write: Write, labels: StarterFile) {
  const cs = starterContours(labels, c), k = (3.1 * MM) / 700;
  let after = x;
  if (cs.length) {
    const out = shape(cs, PLAIN).contours, b = contoursBounds(out)!;
    pg.drawSvgPath(toSvgPath(out), { x: x - b.x0 * k, y, scale: k, color: ink });
    after += (b.x1 - b.x0) * k + 5;
  }
  const hex = `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
  // Custom characters outside the label font are marked by their code.
  let t = '';
  if (!cs.length) t = hex;
  else if (!/^[A-Za-z0-9\u05d0-\u05ea]$/.test(c)) t = describe(c).replace(/ \(.*\)/, '').replace(/^Character .*/, '');
  if (!t) return;
  // Long names shrink to stay above their own box.
  write(pg, t, after, y + 0.6, Math.min(6.5, (right - after) / (t.length * 0.56)), rgb(0.45, 0.48, 0.55));
}
