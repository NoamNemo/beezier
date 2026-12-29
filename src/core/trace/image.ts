/** Offline image clean-up: everything here is plain pixel arithmetic on the user's device. */
export interface Gray { w: number; h: number; d: Float32Array }
export interface Bits { w: number; h: number; d: Uint8Array }
export interface RGBA { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

/** Brightness 0..1, transparent pixels count as white paper. */
export function toGray(im: RGBA): Gray {
  const { width: w, height: h, data: s } = im, d = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i++, j += 4) {
    const a = s[j + 3] / 255, l = (0.299 * s[j] + 0.587 * s[j + 1] + 0.114 * s[j + 2]) / 255;
    d[i] = l * a + 1 - a;
  }
  return { w, h, d };
}
export const isDark = (g: Gray) => { let s = 0; for (let i = 0; i < g.d.length; i += 7) s += g.d[i]; return s / (g.d.length / 7) < 0.42; };
export const invert = (g: Gray): Gray => ({ ...g, d: g.d.map((v) => 1 - v) });

export function blur(g: Gray, radius: number): Gray {
  const r = Math.round(radius);
  if (r < 1) return g;
  const { w, h } = g;
  let a = g.d, b = new Float32Array(a.length);
  const pass = (src: Float32Array, dst: Float32Array, n: number, m: number, sx: number, sy: number) => {
    for (let j = 0; j < m; j++) {
      let sum = 0;
      const at = (i: number) => src[Math.max(0, Math.min(n - 1, i)) * sx + j * sy];
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { dst[i * sx + j * sy] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
  };
  for (let k = 0; k < 2; k++) { pass(a, b, w, h, 1, w); const c = new Float32Array(a.length); pass(b, c, h, w, w, 1); a = c; b = new Float32Array(a.length); }
  return { w, h, d: a };
}
/** Divides out uneven light and shadows by estimating the paper brightness around each pixel. */
export function flattenLight(g: Gray, blocks = 10): Gray {
  const { w, h, d } = g, bs = Math.max(8, Math.ceil(Math.max(w, h) / blocks)), bw = Math.ceil(w / bs), bh = Math.ceil(h / bs), bg = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const hist = new Uint32Array(64);
    let n = 0;
    for (let j = y * bs; j < Math.min(h, (y + 1) * bs); j += 2) for (let i = x * bs; i < Math.min(w, (x + 1) * bs); i += 2) { hist[Math.min(63, (d[j * w + i] * 64) | 0)]++; n++; }
    let k = 63, c = 0;
    while (k > 0 && (c += hist[k]) < n * 0.15) k--;
    bg[y * bw + x] = (k + 0.5) / 64;
  }
  // A block full of ink borrows the paper colour from its neighbours.
  for (let pass = 0; pass < 3; pass++) {
    const src = bg.slice();
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let m = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(bh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(bw - 1, x + 1); i++) m = Math.max(m, src[j * bw + i]);
      bg[y * bw + x] = Math.max(src[y * bw + x], m * 0.8);
    }
  }
  const out = new Float32Array(d.length);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(bh - 1, (y + 0.5) / bs - 0.5)), y0 = fy | 0, y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(bw - 1, (x + 0.5) / bs - 0.5)), x0 = fx | 0, x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
      const b = (bg[y0 * bw + x0] * (1 - tx) + bg[y0 * bw + x1] * tx) * (1 - ty) + (bg[y1 * bw + x0] * (1 - tx) + bg[y1 * bw + x1] * tx) * ty;
      out[y * w + x] = Math.min(1, d[y * w + x] / Math.max(0.05, b));
    }
  }
  return { w, h, d: out };
}
/** Otsu's method: the brightness that best separates ink from paper. */
export function otsu(g: Gray): number {
  const H = new Float64Array(128);
  for (const v of g.d) H[Math.min(127, (v * 128) | 0)]++;
  const n = g.d.length;
  let sum = 0, sb = 0, nb = 0, best = -1, lo = 64, hi = 64;
  H.forEach((c, i) => (sum += i * c));
  for (let i = 0; i < 127; i++) {
    nb += H[i]; sb += i * H[i];
    if (!nb || nb === n) continue;
    const m0 = sb / nb, m1 = (sum - sb) / (n - nb), v = nb * (n - nb) * (m0 - m1) ** 2;
    if (v > best * 1.0001) { best = v; lo = hi = i; } else if (v >= best * 0.9999) hi = i;
  }
  return ((lo + hi) / 2 + 1) / 128;
}
export function threshold(g: Gray, t: number): Bits {
  const d = new Uint8Array(g.d.length);
  for (let i = 0; i < d.length; i++) d[i] = g.d[i] < t ? 1 : 0;
  return { w: g.w, h: g.h, d };
}
export interface Blob { label: number; area: number; x0: number; y0: number; x1: number; y1: number }
/** Connected ink regions (8-neighbour). Bounds are inclusive. */
export function blobs(b: Bits): { labels: Int32Array; list: Blob[] } {
  const { w, h, d } = b, labels = new Int32Array(d.length), list: Blob[] = [], stack: number[] = [];
  for (let s = 0; s < d.length; s++) {
    if (!d[s] || labels[s]) continue;
    const k: Blob = { label: list.length + 1, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
    list.push(k); labels[s] = k.label; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i / w) | 0;
      k.area++; k.x0 = Math.min(k.x0, x); k.x1 = Math.max(k.x1, x); k.y0 = Math.min(k.y0, y); k.y1 = Math.max(k.y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && d[j] && !labels[j]) { labels[j] = k.label; stack.push(j); }
      }
    }
  }
  return { labels, list };
}
export function keepBlobs(b: Bits, keep: (k: Blob) => boolean): Bits {
  const { labels, list } = blobs(b), ok = list.map(keep), d = new Uint8Array(b.d.length);
  for (let i = 0; i < d.length; i++) if (labels[i] && ok[labels[i] - 1]) d[i] = 1;
  return { ...b, d };
}
export const inkCount = (b: Bits) => { let n = 0; for (const v of b.d) n += v; return n; };
export function resize(im: RGBA, max: number): { im: RGBA; k: number } {
  const k = Math.min(1, max / Math.max(im.width, im.height));
  if (k === 1) return { im, k };
  const w = Math.round(im.width * k), h = Math.round(im.height * k), data = new Uint8ClampedArray(w * h * 4), s = im.data;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y / k), y1 = Math.min(im.height, Math.max(y0 + 1, Math.floor((y + 1) / k)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x / k), x1 = Math.min(im.width, Math.max(x0 + 1, Math.floor((x + 1) / k)));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * im.width + i) * 4; r += s[o]; g += s[o + 1]; b += s[o + 2]; a += s[o + 3]; n++; }
      const o = (y * w + x) * 4; data[o] = r / n; data[o + 1] = g / n; data[o + 2] = b / n; data[o + 3] = a / n;
    }
  }
  return { im: { width: w, height: h, data }, k };
}
