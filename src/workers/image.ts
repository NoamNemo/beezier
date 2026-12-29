/** Photos and scans → letters, off the main thread. Nothing leaves the device. */
import type { Metrics, Pt } from '../core/model/types';
import { pageChars } from '../core/template/layout';
import { CellOptions, findLetters, findPage, Found, isBilevel, manualPage, pixelsPerMm, readCell } from '../core/template/read';
import { Bits, Gray, RGBA, toGray } from '../core/trace/image';
import { SingleOptions, traceLetter } from '../core/trace/trace';
import { serve } from './rpc';

const open = new Map<number, { g: Gray; bilevel: boolean; found: Found }>();
let last = 0;
/** Bits → small see-through picture for previews. */
const picture = (b: Bits): ImageData => { const d = new Uint8ClampedArray(b.w * b.h * 4); b.d.forEach((v, i) => { if (v) { d[i * 4] = 22; d[i * 4 + 1] = 32; d[i * 4 + 2] = 58; d[i * 4 + 3] = 255; } }); return new ImageData(d, b.w, b.h); };
const tell = (f: number) => (self as unknown as Worker).postMessage({ t: 'progress', f });

export interface OpenPage { key: number; page: number | null; markers: number; ready: boolean; pxPerMm: number }
export interface Cell { char: string; contours: import('../core/model/types').Contour[]; empty: boolean; touchesEdge: boolean }
const done = (key: number, found: Found): OpenPage => ({ key, page: found.page, markers: found.markers, ready: !!found.h, pxPerMm: found.h ? pixelsPerMm(found.h) : 0 });
serve({
  async trace(im: RGBA, char: string, m: Metrics, o: SingleOptions) {
    const r = await traceLetter(im, char, m, o);
    return { contours: r.contours, place: r.place, preview: picture(r.bits) };
  },
  openPage(im: RGBA): OpenPage {
    const found = findPage(im), g = toGray(im), key = ++last;
    open.set(key, { g, bilevel: isBilevel(g), found });
    return done(key, found);
  },
  /** The user showed where the corners are. */
  setCorners(key: number, page: number, corners: Pt[]): OpenPage { const o = open.get(key)!; o.found = manualPage(page, corners); return done(key, o.found); },
  async readPage(key: number, custom: string[][], o: CellOptions): Promise<Cell[]> {
    const { g, bilevel, found } = open.get(key)!, chars = pageChars(found.page!, custom);
    if (!chars) throw new Error('This page has your own characters on it, but it belongs to another font project.');
    const out: Cell[] = [];
    for (let i = 0; i < chars.length; i++) { const { preview: _, ...c } = await readCell(g, found.h!, i, chars[i], bilevel, o); out.push(c); tell((i + 1) / chars.length); }
    return out;
  },
  async readCell(key: number, i: number, char: string, o: CellOptions): Promise<Cell> {
    const { g, bilevel, found } = open.get(key)!, { preview: _, ...c } = await readCell(g, found.h!, i, char, bilevel, o);
    return c;
  },
  closePages() { open.clear(); },
  async letters(im: RGBA, o: CellOptions, rtl: boolean) { return (await findLetters(im, o, rtl)).map(({ bits: _, ...l }) => l); },
});
