/** Minimal OpenType container reader/writer plus the tables opentype.js cannot write. */
import type { Contour, Pt } from '../model/types';
import { Cubic, evalCubic, isLine, segments, split } from '../geometry/curve';

export class Bytes {
  b: number[] = [];
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { this.b.push((v >> 8) & 255, v & 255); return this; }
  u32(v: number) { return this.u16(Math.floor(v / 65536) & 0xffff).u16(v & 0xffff); }
  add(o: Bytes | ArrayLike<number>) { const a = o instanceof Bytes ? o.b : o; for (let i = 0; i < a.length; i++) this.b.push(a[i]); return this; }
  get length() { return this.b.length; }
  out() { return Uint8Array.from(this.b); }
}
export type Tables = Map<string, Uint8Array>;
export function readTables(buf: ArrayBuffer): Tables {
  const v = new DataView(buf), t: Tables = new Map();
  for (let i = 0; i < v.getUint16(4); i++) {
    const o = 12 + i * 16, tag = String.fromCharCode(...new Uint8Array(buf, o, 4));
    t.set(tag, new Uint8Array(buf.slice(v.getUint32(o + 8), v.getUint32(o + 8) + v.getUint32(o + 12))));
  }
  return t;
}
const checksum = (d: Uint8Array) => { let s = 0; for (let i = 0; i < d.length; i += 4) s = (s + (((d[i] << 24) | ((d[i + 1] ?? 0) << 16) | ((d[i + 2] ?? 0) << 8) | (d[i + 3] ?? 0)) >>> 0)) >>> 0; return s; };
export function writeTables(t: Tables, trueType: boolean): Uint8Array {
  const tags = [...t.keys()].sort((a, b) => (a < b ? -1 : 1)), n = tags.length, p = Math.floor(Math.log2(n)), head = new Uint8Array(t.get('head')!);
  head.set([0, 0, 0, 0], 8);
  t.set('head', head);
  const size = 12 + n * 16 + tags.reduce((s, k) => s + ((t.get(k)!.length + 3) & ~3), 0), out = new Uint8Array(size), v = new DataView(out.buffer);
  v.setUint32(0, trueType ? 0x00010000 : 0x4f54544f);
  v.setUint16(4, n); v.setUint16(6, 2 ** p * 16); v.setUint16(8, p); v.setUint16(10, n * 16 - 2 ** p * 16);
  let at = 12 + n * 16, headAt = 0;
  tags.forEach((k, i) => {
    const d = t.get(k)!, o = 12 + i * 16;
    for (let j = 0; j < 4; j++) out[o + j] = k.charCodeAt(j);
    v.setUint32(o + 4, checksum(d)); v.setUint32(o + 8, at); v.setUint32(o + 12, d.length);
    if (k === 'head') headAt = at;
    out.set(d, at); at += (d.length + 3) & ~3;
  });
  v.setUint32(headAt + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

/** Cubic → quadratic within `tol` units; returns off/on point pairs. */
function toQuads(s: Cubic, tol = 0.6): [Pt, Pt][] {
  for (let n = 1; ; n++) {
    const out: [Pt, Pt][] = [];
    let rest = s, ok = true;
    for (let i = 0; i < n; i++) {
      const [c, r] = i < n - 1 ? split(rest, 1 / (n - i)) : [rest, rest];
      const q = { x: (3 * (c[1].x + c[2].x) - c[0].x - c[3].x) / 4, y: (3 * (c[1].y + c[2].y) - c[0].y - c[3].y) / 4 };
      for (const t of [0.25, 0.5, 0.75]) {
        const a = evalCubic(c, t), u = 1 - t, x = u * u * c[0].x + 2 * u * t * q.x + t * t * c[3].x, y = u * u * c[0].y + 2 * u * t * q.y + t * t * c[3].y;
        if (Math.hypot(a.x - x, a.y - y) > tol) ok = false;
      }
      out.push([q, c[3]]); rest = r;
    }
    if (ok || n > 12) return out;
  }
}
const R = Math.round;
export function glyfTables(glyphs: Contour[][]) {
  const glyf = new Bytes(), loca = new Bytes();
  let maxPts = 0, maxCont = 0;
  for (const cs of glyphs) {
    loca.u32(glyf.length);
    const conts = cs.map((c) => {
      // TrueType fills clockwise outlines, the reverse of CFF.
      const pts: { x: number; y: number; on: boolean }[] = [];
      for (const s of segments(c)) {
        if (isLine(s)) pts.push({ x: R(s[3].x), y: R(s[3].y), on: true });
        else for (const [q, e] of toQuads(s)) pts.push({ x: R(q.x), y: R(q.y), on: false }, { x: R(e.x), y: R(e.y), on: true });
      }
      const u = pts.filter((p, i) => { const q = pts[(i - 1 + pts.length) % pts.length]; return !(p.on && q.on && p.x === q.x && p.y === q.y); });
      return u.reverse();
    }).filter((p) => p.length > 2);
    if (!conts.length) continue;
    const all = conts.flat(), xs = all.map((p) => p.x), ys = all.map((p) => p.y);
    maxPts = Math.max(maxPts, all.length); maxCont = Math.max(maxCont, conts.length);
    glyf.u16(conts.length).u16(Math.min(...xs)).u16(Math.min(...ys)).u16(Math.max(...xs)).u16(Math.max(...ys));
    let e = -1;
    for (const c of conts) glyf.u16((e += c.length));
    glyf.u16(0);
    const flags = new Bytes(), dx = new Bytes(), dy = new Bytes();
    let px = 0, py = 0;
    all.forEach((p, i) => {
      let f = (p.on ? 1 : 0) | (i === 0 ? 0x40 : 0);
      const enc = (d: number, b: Bytes, short: number, same: number) => { if (!d) f |= same; else if (Math.abs(d) < 256) { f |= short | (d > 0 ? same : 0); b.u8(Math.abs(d)); } else b.u16(d); };
      enc(p.x - px, dx, 2, 16); enc(p.y - py, dy, 4, 32);
      flags.u8(f); px = p.x; py = p.y;
    });
    glyf.add(flags).add(dx).add(dy);
    while (glyf.length % 4) glyf.u8(0);
  }
  loca.u32(glyf.length);
  const maxp = new Bytes().u32(0x00010000).u16(glyphs.length).u16(maxPts).u16(maxCont);
  for (const v of [0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0]) maxp.u16(v);
  return { glyf: glyf.out(), loca: loca.out(), maxp: maxp.out() };
}

export interface KernClasses {
  /** glyph ids per class; class numbers are index + 1. */
  first: number[][]; second: number[][];
  value(i: number, j: number): number;
}
function classDef(classes: number[][], keep: (i: number) => number) {
  const g = classes.flatMap((ids, i) => (keep(i) ? ids.map((id) => [id, keep(i)]) : [])).sort((a, b) => a[0] - b[0]);
  const b = new Bytes().u16(2).u16(g.length);
  for (const [id, c] of g) b.u16(id).u16(id).u16(c);
  return b;
}
/** Class-based pair kerning. Hebrew lookups also shift the first glyph, as right-to-left text needs. */
function pairLookup(k: KernClasses, rtl: boolean): Bytes[] {
  const subs: Bytes[] = [], n2 = k.second.length, cell = rtl ? 4 : 2, per = Math.max(1, Math.floor(30000 / ((n2 + 1) * cell)));
  for (let s = 0; s < k.first.length; s += per) {
    const idx = k.first.slice(s, s + per).map((_, i) => s + i);
    const m = new Bytes();
    for (let i = 0; i <= idx.length; i++) for (let j = 0; j <= n2; j++) { const v = i && j ? k.value(idx[i - 1], j - 1) : 0; if (rtl) m.u16(v); m.u16(v); }
    const cov = new Bytes(), ids = idx.flatMap((i) => k.first[i]).sort((a, b) => a - b);
    cov.u16(1).u16(ids.length);
    ids.forEach((id) => cov.u16(id));
    const c1 = classDef(k.first, (i) => (i >= s && i < s + per ? i - s + 1 : 0)), c2 = classDef(k.second, (i) => i + 1);
    const o = 16 + m.length;
    subs.push(new Bytes().u16(2).u16(o).u16(rtl ? 5 : 4).u16(0).u16(o + cov.length).u16(o + cov.length + c1.length).u16(idx.length + 1).u16(n2 + 1).add(m).add(cov).add(c1).add(c2));
  }
  return subs;
}
export function gposTable(ltr: KernClasses | null, rtl: KernClasses | null): Uint8Array | null {
  const lookups: Bytes[][] = [], feats: { lookup: number }[] = [];
  const scripts: { tag: string; feat: number }[] = [];
  if (ltr) { feats.push({ lookup: lookups.length }); lookups.push(pairLookup(ltr, false)); scripts.push({ tag: 'DFLT', feat: feats.length - 1 }, { tag: 'latn', feat: feats.length - 1 }); }
  if (rtl) { feats.push({ lookup: lookups.length }); lookups.push(pairLookup(rtl, true)); if (!ltr) scripts.push({ tag: 'DFLT', feat: 0 }); scripts.push({ tag: 'hebr', feat: feats.length - 1 }); }
  if (!lookups.length) return null;
  scripts.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const tag = (b: Bytes, t: string) => { for (const c of t) b.u8(c.charCodeAt(0)); return b; };
  const sl = new Bytes().u16(scripts.length);
  scripts.forEach((s, i) => tag(sl, s.tag).u16(2 + scripts.length * 6 + i * 12));
  for (const s of scripts) sl.u16(4).u16(0).u16(0).u16(0xffff).u16(1).u16(s.feat);
  const fl = new Bytes().u16(feats.length);
  feats.forEach((_, i) => tag(fl, 'kern').u16(2 + feats.length * 6 + i * 6));
  for (const f of feats) fl.u16(0).u16(1).u16(f.lookup);
  // Extension lookups carry 32-bit offsets, so large kerning tables stay valid.
  const nSub = lookups.map((l) => l.length), headLen = lookups.map((l) => 6 + l.length * 2);
  const ll = new Bytes().u16(lookups.length);
  let at = 2 + lookups.length * 2;
  const starts = lookups.map((_, i) => { const a = at; at += headLen[i] + nSub[i] * 8; return a; });
  starts.forEach((a) => ll.u16(a));
  let data = at;
  const bodies = new Bytes();
  lookups.forEach((l, i) => {
    ll.u16(9).u16(0).u16(l.length);
    l.forEach((_, j) => ll.u16(headLen[i] + j * 8));
    l.forEach((s, j) => { const self = starts[i] + headLen[i] + j * 8; ll.u16(1).u16(2).u32(data - self); bodies.add(s); data += s.length; });
  });
  const h = 10;
  return new Bytes().u32(0x00010000).u16(h).u16(h + sl.length).u16(h + sl.length + fl.length).add(sl).add(fl).add(ll).add(bodies).out();
}
