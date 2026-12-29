/** Draws the app icons from the bee in the logo. Run after changing src/assets/logo.svg: NODE_PATH=$(npm root -g) node scripts/build-icons.mjs
 *  Phones only fetch an icon again when its name changes, so give the files a new name together with a new drawing. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), INK = '#16203a', NAME = 'bee', logo = readFileSync(at('src/assets/logo.svg'), 'utf8');
// The bee is the first group inside the logo, the letters follow it.
const [, open, bee] = /^<svg[^>]*>(<g [^>]*>)([\s\S]*?)<g transform="translate\(1070 0\)">/.exec(logo) ?? [];
if (!bee) throw new Error('The bee was not found in the logo.');
const art = `${open}${bee}</g>`, browser = await chromium.launch(), page = await browser.newPage();
await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" color="${INK}" viewBox="-400 -1300 1800 1800" width="1800" height="1800">${art}</svg>`);
/** The middle of the bee and the size that it needs, line width included. */
const size = await page.evaluate(async () => {
  const s = new XMLSerializer().serializeToString(document.querySelector('svg')), i = new Image(); i.src = `data:image/svg+xml,${encodeURIComponent(s)}`; await i.decode();
  const c = document.createElement('canvas'); c.width = c.height = 1800; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, 1800, 1800).data, on = [];
  for (let k = 3; k < d.length; k += 4) if (d[k] > 127) on.push([((k - 3) / 4) % 1800 - 400, Math.floor((k - 3) / 7200) - 1300]);
  const xs = on.map((p) => p[0]).reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [1e9, -1e9]), ys = on.map((p) => p[1]).reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [1e9, -1e9]), cx = (xs[0] + xs[1]) / 2, cy = (ys[0] + ys[1]) / 2;
  return { cx, cy, side: Math.max(xs[1] - xs[0], ys[1] - ys[0]), round: 2 * on.reduce((m, p) => Math.max(m, Math.hypot(p[0] - cx, p[1] - cy)), 0) };
});
/** `fill`: how much of the tile the bee takes up. */
const tile = (radius, box) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" color="${INK}"><rect width="512" height="512" rx="${radius}" fill="#fff"/><g transform="translate(256 256) scale(${(512 / box).toFixed(5)}) translate(${-size.cx} ${-size.cy})">${art}</g></svg>\n`;
const usual = tile(112, size.side / 0.78), full = tile(0, size.side / 0.74), masked = tile(0, size.round / 0.76);
writeFileSync(at(`public/${NAME}.svg`), usual);
for (const [name, svg, px] of [['192', usual, 192], ['512', usual, 512], ['apple', full, 180], ['maskable', masked, 512]]) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg style="display:block" width="${px}" height="${px}" `)}`);
  await page.screenshot({ path: at(`public/${NAME}-${name}.png`), omitBackground: true });
}
await browser.close();
console.log('bee', size);
