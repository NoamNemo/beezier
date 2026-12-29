/** Converts open source fonts into the compact, editable starter sets in public/starters. Run: npm run starters */
import { readFileSync, writeFileSync } from 'node:fs';
import decompress from 'wawoff2/decompress';
import { parse } from 'opentype.js';
import { ACCENTS, DEFAULT_ORDER, decompose, HEBREW, HEBREW_PUNCT } from '../src/core/charsets';
import { contoursBounds, dist, flatten, polyArea, reverse, transform } from '../src/core/geometry/curve';
import { mergeOverlaps } from '../src/core/geometry/boolean';
import { refit } from '../src/core/geometry/fit';
import { fromCommands } from '../src/core/font/import';
import { parsePath } from '../src/core/trace/path';
import type { Contour, Metrics } from '../src/core/model/types';
import { encodeContours, StarterFile } from '../src/core/model/starters';
import { starterContours } from './line-letters';

const files = (pkg: string, w: number) => ['latin', 'latin-ext', 'hebrew', 'extra'].map((s) => new URL(`../node_modules/@fontsource/${pkg}/files/${pkg}-${s}-${w}-normal.woff2`, import.meta.url));
const need = DEFAULT_ORDER.filter((c) => !decompose(c));
/** Same mark, other code point. */
const ALIAS: Record<string, string[]> = { ˋ: ['`', '\u0300'], '´': ['\u0301'], ˆ: ['\u0302'], '˜': ['\u0303'], '¨': ['\u0308'], '˚': ['\u030a'], ˇ: ['\u030c'], '¯': ['\u0304', 'ˉ'], '˘': ['\u0306'], '˙': ['\u0307'], '˝': ['\u030b'], '¸': ['\u0327'], '˛': ['\u0328'], '־': ['-'], '׳': ['’', "'"], '״': ['”', '"'] };
const round = (n: number) => Math.round(n);

/** Fewer, better placed points than the TrueType original, within half a unit of it. */
function tidy(c: Contour): Contour {
  const pts = flatten(c, 5, 0.05), a = polyArea(pts), k = refit(a < 0 ? pts.reverse() : pts, 0.7);
  return { ...(a < 0 ? reverse(k) : k), mode: c.mode };
}
async function outlineFont(id: string, name: string, look: string, copyright: string, pkg: string, weight: number): Promise<StarterFile> {
  const fonts: any[] = [];
  // One at a time: the decompressor returns a view into memory that its next call overwrites.
  for (const f of files(pkg, weight)) { const b = await decompress(readFileSync(f)); fonts.push(parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); }
  const find = (c: string) => { for (const f of fonts) { const g = f.charToGlyph(c); if (g.index && g.path.commands.length) return { f, g }; } return null; };
  const k = 1000 / fonts[0].unitsPerEm, top = (c: string) => find(c)!.g.getMetrics().yMax * k, metrics: Metrics = { upm: 1000, asc: round(Math.max(top('b'), top('H'))), cap: round(top('H')), xh: round(top('x')), desc: Math.min(-180, round(find('p')!.g.getMetrics().yMin * k)), heb: round(top('ה')) };
  const out: StarterFile = { id, name, look, copyright, metrics, space: round((fonts[0].charToGlyph(' ').advanceWidth ?? 250) * k), glyphs: {} };
  const missing: string[] = [], merged: string[] = [];
  for (const c of need) {
    let hit = find(c), alias = false;
    if (!hit) for (const a of ALIAS[c] ?? []) if ((hit = find(a))) { alias = true; break; }
    if (!hit) { missing.push(c); continue; }
    const raw = fromCommands(hit.g.path.commands, (p) => ({ x: p.x * k, y: p.y * k })), one = mergeOverlaps(raw), cs = one.map(tidy), b = contoursBounds(cs)!;
    if (one !== raw) merged.push(c);
    const mark = ACCENTS.includes(c);
    out.glyphs[c] = mark || alias ? { d: encodeContours(cs) } : { d: encodeContours(cs), s: [round(b.x0), round(hit.g.advanceWidth * k - b.x1)] };
  }
  console.log(id, metrics, 'glyphs', Object.keys(out.glyphs).length, 'missing', missing.join('') || '-', 'merged', merged.join('') || '-');
  return out;
}
function lineFont(): StarterFile {
  const svg = readFileSync(new URL('./sources/relief-singleline.svg', import.meta.url), 'utf8'), src = new Map<string, string>();
  const un = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  for (const m of svg.matchAll(/<glyph\b([^>]*?)\/>/gs)) { const u = /\bunicode="([^"]*)"/.exec(m[1]), d = /\bd="([^"]*)"/s.exec(m[1]); if (u && d) src.set(un(u[1]), d[1]); }
  // Relief's capitals stand 675 high on their centre lines; with an 80-unit pen they should span 0 to 700.
  const k = 620 / 675, glyphs: StarterFile['glyphs'] = {}, own: string[] = [];
  for (const c of need) {
    const d = [c, ...(HEBREW_PUNCT.includes(c) ? [] : ALIAS[c] ?? [])].map((a) => src.get(a)).find(Boolean);
    let cs: Contour[];
    if (d && !HEBREW.includes(c)) cs = transform(parsePath(d, (p) => p, true), k, 0, 0, k, 0, 40).map(merge);
    else { own.push(c); cs = starterContours(c); }
    glyphs[c] = { d: encodeContours(cs), w: cs.map((s) => s.stroke?.width ?? 80) };
  }
  const top = (c: string) => contoursBounds(parseAll(glyphs[c].d))!.y1 + 40, low = (c: string) => contoursBounds(parseAll(glyphs[c].d))!.y0 - 40;
  const metrics: Metrics = { upm: 1000, asc: round(top('b')), cap: 700, xh: round(top('x')), desc: round(low('p')), heb: 600 };
  console.log('line', metrics, 'own drawings', own.join(''));
  return { id: 'line', name: 'Relief SingleLine', look: 'Line letters', copyright: 'Copyright 2022 The Relief SingleLine Project Authors (https://github.com/isdat-type/Relief-SingleLine)', metrics, space: 250, line: true, glyphs };
}
const parseAll = (d: string[]) => d.flatMap((p) => parsePath(p.replace(/^-/, ''), (q) => q, true));
/** Joins points that sit almost on top of each other. */
function merge(c: Contour): Contour {
  const nodes = c.nodes.filter((n, i) => !(i && !n.in && !n.out && !c.nodes[i - 1].out && dist(n, c.nodes[i - 1]) < 7 && c.nodes.length > 2));
  return { ...c, nodes };
}
const all = [
  await outlineFont('heebo', 'Heebo', 'Clean', 'Copyright 2014 The Heebo Project Authors (https://github.com/OdedEzer/heebo)', 'heebo', 400),
  await outlineFont('rubik', 'Rubik', 'Soft', 'Copyright 2015 The Rubik Project Authors (https://github.com/googlefonts/rubik)', 'rubik', 400),
  await outlineFont('frank', 'Frank Ruhl Libre', 'Classic', 'Copyright 2015 The Frank Ruhl Libre Project Authors (https://github.com/fontef/frankruhllibre)', 'frank-ruhl-libre', 400),
  await outlineFont('secular', 'Secular One', 'Bold', 'Copyright 2016 The Secular One Project Authors (https://github.com/googlefonts/secular)', 'secular-one', 400),
  await outlineFont('amatic', 'Amatic SC', 'Handwritten', 'Copyright 2015 The Amatic SC Project Authors (https://github.com/googlefonts/AmaticSC)', 'amatic-sc', 700),
  lineFont(),
];
for (const f of all) writeFileSync(new URL(`../public/starters/${f.id}.json`, import.meta.url), JSON.stringify(f));
/** A ready-to-show sample line for the start screen, y pointing down. */
function sample(f: StarterFile, text: string) {
  let x = 0, d = '';
  for (const c of text) {
    const cs = parseAll(f.glyphs[c].d), b = contoursBounds(cs)!, gap = f.line ? 90 : 45, moved = transform(cs, 1, 0, 0, -1, x - b.x0 + (f.line ? 40 : 0), 0);
    d += encodeContours(moved).join(''); x += b.x1 - b.x0 + gap;
  }
  return { d, w: Math.round(x) };
}
writeFileSync(new URL('../src/assets/starters.json', import.meta.url), JSON.stringify(all.map((f) => ({ id: f.id, name: f.name, look: f.look, line: !!f.line, samples: { english: sample(f, 'Aag'), hebrew: sample(f, 'שבא'), both: sample(f, 'Aagש') } })), null, 1));
