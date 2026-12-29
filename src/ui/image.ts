import type { RGBA } from '../core/trace/image';

const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/** Opens a photo or scan the right way up, no larger than `max` pixels. */
export async function readImage(file: Blob, max = 3300): Promise<HTMLCanvasElement> {
  let b: ImageBitmap;
  try { b = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('This picture could not be opened. Save it as JPG or PNG and try again.'); }
  const k = Math.min(1, max / Math.max(b.width, b.height)), c = canvasOf(b.width * k, b.height * k), x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return c;
}
export function pixels(c: HTMLCanvasElement, r = { x: 0, y: 0, w: c.width, h: c.height }, max = 1200): RGBA {
  const k = Math.min(1, max / Math.max(r.w, r.h)), o = canvasOf(r.w * k, r.h * k), x = o.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high'; x.drawImage(c, r.x, r.y, r.w, r.h, 0, 0, o.width, o.height);
  const d = x.getImageData(0, 0, o.width, o.height);
  return { width: d.width, height: d.height, data: d.data };
}
export function dataUrl(im: RGBA, max = 700): string {
  const c = canvasOf(im.width, im.height);
  c.getContext('2d')!.putImageData(new ImageData(im.data as Uint8ClampedArray<ArrayBuffer>, im.width, im.height), 0, 0);
  const k = Math.min(1, max / Math.max(im.width, im.height)), o = canvasOf(im.width * k, im.height * k);
  o.getContext('2d')!.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL('image/jpeg', 0.8);
}
/** Scanner apps often save PDF. Their pages are photos inside a wrapper, which can be taken out directly. */
export async function pagesOf(file: File): Promise<Blob[]> {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) return [file];
  const { PDFDocument, PDFName, PDFRawStream } = await import('pdf-lib');
  let doc: import('pdf-lib').PDFDocument;
  try { doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true }); } catch { throw new Error('This PDF could not be opened.'); }
  const out: { size: number; blob: Blob }[] = [];
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream) || o.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
    const f = String(o.dict.get(PDFName.of('Filter'))), w = Number(String(o.dict.get(PDFName.of('Width'))));
    if (w > 500 && /DCTDecode/.test(f) && !/Flate|ASCII/.test(f)) out.push({ size: o.contents.length, blob: new Blob([o.contents as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }) });
  }
  if (!out.length) throw new Error('No scanned photo was found in this PDF. Save the scan as JPG or PNG, or take a photo of the page.');
  return out.map((x) => x.blob);
}
