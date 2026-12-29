import { Font, Glyph as OTGlyph, Path } from 'opentype.js';
import { glyphName, isHebrew } from '../charsets';
import { dist, isLine, segments, fromSegments, Cubic } from '../geometry/curve';
import { makeKerner } from '../geometry/kerning';
import { computeOutline } from '../geometry/outline';
import { creditsOf, isDrawn } from '../model/project';
import type { Contour, Outline, Project, Pt } from '../model/types';
import { glyfTables, gposTable, KernClasses, readTables, writeTables } from './sfnt';

export type Format = 'otf' | 'ttf' | 'woff2';
const r = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });
/** Whole-unit coordinates, without segments that collapse. */
export function roundContour(c: Contour): Contour | null {
  const segs = segments(c).map((s): Cubic => {
    const a = r(s[0]), b = r(s[3]);
    return isLine(s) ? [a, a, b, b] : [a, r(s[1]), r(s[2]), b];
  }).filter((s) => dist(s[0], s[3]) > 0);
  return segs.length > 1 ? fromSegments(segs, true) : null;
}
const LICENSES = {
  OFL: ['This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org', 'https://openfontlicense.org'],
  CC0: ['Dedicated to the public domain under CC0 1.0 Universal.', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  personal: ['Free for personal use. Contact the designer for any other use.', ''],
} as const;
const WEIGHTS: Record<string, number> = { thin: 100, extralight: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 };
/** Programs tell fonts apart by a name in plain letters. Names in other scripts get a code of their own. */
export const safeName = (s: string) => s.normalize('NFKD').replace(/[^A-Za-z0-9]/g, '') || `Font${[...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7).toString(36).toUpperCase()}`;

function notdef(cap: number): Contour[] {
  const box = (x0: number, y0: number, x1: number, y1: number, ccw: boolean): Contour => {
    const n = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    return { nodes: ccw ? n : n.reverse(), closed: true };
  };
  return [box(50, 0, 450, cap, true), box(100, 50, 400, cap - 50, false)];
}
export interface FontFile { data: Uint8Array; chars: string[]; kernPairs: number }

export function buildFont(p: Project, format: 'otf' | 'ttf', outline: (c: string) => Outline = (c) => computeOutline(p, c)): FontFile {
  const chars = p.order.filter((c) => c !== ' ' && c !== '\u00a0' && isDrawn(p, c)).sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);
  if (!chars.length) throw new Error('Draw at least one letter before you export.');
  const outs = new Map(chars.map((c) => [c, outline(c)]));
  const glyphs: { name: string; unicodes: number[]; advance: number; contours: Contour[] }[] = [
    { name: '.notdef', unicodes: [], advance: 500, contours: notdef(p.metrics.cap) },
    { name: 'space', unicodes: [32, 160], advance: Math.round(p.style.space), contours: [] },
    ...chars.map((c) => ({ name: glyphName(c), unicodes: [c.codePointAt(0)!], advance: outs.get(c)!.advance, contours: outs.get(c)!.contours.map(roundContour).filter((k): k is Contour => !!k) })),
  ];
  // The grave accent key (`) and the grave mark share a drawing when only one of them exists.
  const { meta, metrics } = p, family = meta.family.trim() || 'My Font', style = meta.style || 'Regular', ribbi = style === 'Regular' || style === 'Bold';
  let top = metrics.asc, low = metrics.desc;
  for (const o of outs.values()) if (o.bounds) { top = Math.max(top, o.bounds.y1); low = Math.min(low, o.bounds.y0); }
  const asc = Math.min(1300, Math.ceil(Math.max(top, 900) / 10) * 10), desc = Math.max(-600, Math.floor(Math.min(low, -230) / 10) * 10);
  const credits = creditsOf(p), bound = credits.find((s) => s.license === undefined) ? LICENSES.OFL : credits.length ? [credits.map((s) => s.license).join('\n'), ''] : null;
  const [lic, licUrl] = bound ? bound : meta.license === 'custom' ? [meta.licenseText, ''] : LICENSES[meta.license];
  const weight = WEIGHTS[style.toLowerCase()] ?? 400, year = new Date().getFullYear();
  const font = new Font({
    familyName: ribbi ? family : `${family} ${style}`, styleName: ribbi ? style : 'Regular', fullName: style === 'Regular' ? family : `${family} ${style}`,
    postScriptName: `${safeName(family)}-${style}`, designer: meta.designer || ' ', manufacturer: meta.designer || ' ', license: lic || ' ', licenseURL: licUrl || ' ',
    copyright: `${credits.map((s) => s.copyright).filter(Boolean).join('. ')}${credits.length ? '. Modified version: ' : ''}Copyright ${year} ${meta.designer || `The ${family} Project Authors`}`, version: `Version ${meta.version}`, description: credits.length ? `Made with Beezier, starting from ${credits.map((s) => s.name).join(', ')}` : 'Made with Beezier',
    unitsPerEm: metrics.upm, ascender: asc, descender: desc, weightClass: weight,
    glyphs: glyphs.map((g) => {
      const path = new Path();
      for (const c of g.contours) {
        const s = segments(c);
        path.moveTo(s[0][0].x, s[0][0].y);
        // The closing straight side is implied.
        s.forEach((k, i) => (isLine(k) ? i < s.length - 1 && path.lineTo(k[3].x, k[3].y) : path.curveTo(k[1].x, k[1].y, k[2].x, k[2].y, k[3].x, k[3].y)));
        path.close();
      }
      return new OTGlyph({ name: g.name, unicode: g.unicodes[0], unicodes: g.unicodes, advanceWidth: g.advance, path });
    }),
    tables: { os2: {
      ulCodePageRange1: 1 | (chars.some((c) => /[\u0100-\u017f]/.test(c)) ? 2 : 0) | (chars.some(isHebrew) ? 32 : 0), sxHeight: metrics.xh, sCapHeight: metrics.cap, fsSelection: (style === 'Bold' ? 32 : 64) | 128,
      usWinAscent: Math.max(asc, Math.ceil(top)), usWinDescent: Math.max(-desc, Math.ceil(-low)), achVendID: 'INKS',
    } },
  });
  if (!ribbi) for (const k of ['unicode', 'macintosh', 'windows']) { font.names[k].preferredFamily = { en: family }; font.names[k].preferredSubfamily = { en: style }; }
  const t = readTables(font.toArrayBuffer());
  // Version 4 allows the "use typographic line height" flag; the bold flag is only for the style named Bold.
  t.get('OS/2')![1] = 4;
  t.get('head')!.set([0, style === 'Bold' ? 1 : 0], 44);
  const { ltr, rtl, pairs } = kernClasses(p, chars, outs);
  const gpos = gposTable(ltr, rtl);
  if (gpos) t.set('GPOS', gpos);
  if (format === 'ttf') {
    const g = glyfTables(glyphs.map((k) => k.contours)), head = new Uint8Array(t.get('head')!);
    head[50] = 0; head[51] = 1;
    t.delete('CFF ');
    t.set('head', head).set('glyf', g.glyf).set('loca', g.loca).set('maxp', g.maxp).set('gasp', Uint8Array.from([0, 1, 0, 1, 255, 255, 0, 15]));
  }
  return { data: writeTables(t, format === 'ttf'), chars, kernPairs: pairs };
}
function kernClasses(p: Project, chars: string[], outs: Map<string, Outline>) {
  const k = makeKerner(p, (c) => outs.get(c)), id = new Map(chars.map((c, i) => [c, i + 2])), groups = new Map<string, number[]>();
  for (const c of chars) { const g = k.classOf(c); groups.set(g, [...(groups.get(g) ?? []), id.get(c)!]); }
  const reps = [...groups.keys()], heb = reps.filter(isHebrew), other = reps.filter((c) => !isHebrew(c));
  let pairs = 0;
  const make = (a: string[], b: string[]): KernClasses | null => {
    const first = a.filter((x) => b.some((y) => k.get(x, y))), second = b.filter((y) => a.some((x) => k.get(x, y)));
    if (!first.length) return null;
    for (const x of first) for (const y of second) if (k.get(x, y)) pairs++;
    return { first: first.map((c) => groups.get(c)!), second: second.map((c) => groups.get(c)!), value: (i, j) => k.get(first[i], second[j]) };
  };
  return { ltr: make(other, other), rtl: heb.length ? make(heb, reps) : null, pairs };
}
