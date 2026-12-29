import { blank, choose, expect, file, tab, test, tool } from './kit';

const paper = async (page: import('@playwright/test').Page) => { await page.goto('./'); await page.getByRole('button', { name: /Write on paper/ }).click(); await expect(page.getByRole('heading', { name: 'Print the template' })).toBeVisible(); };
const read = (page: import('@playwright/test').Page, f: Parameters<typeof choose>[2]) => choose(page, page.getByRole('button', { name: 'Choose files' }), f);
test('print, photograph, read and add', async ({ page }) => {
  await paper(page);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save 3 pages: English' }).click()]); expect(d.suggestedFilename()).toBe('My Font template English.pdf');
  await read(page, [file('page-photo.jpg'), file('page-scan.jpg')]);
  await expect(page.locator('.pick')).toHaveCount(58, { timeout: 25_000 });
  await page.locator('.pick').first().click(); await page.getByText('Add this letter').click(); await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Add 57 letters to my font' }).click();
  await expect(page.getByText('57 letters added.')).toBeVisible(); await expect(page.getByRole('button', { name: 'Capital B' }).locator('.glyph')).toBeVisible(); await expect(page.getByRole('button', { name: 'Capital A', exact: true }).locator('.glyph')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).last().click(); await expect(page.locator('.cell .glyph')).toHaveCount(0);
});
test('a scanned PDF works like a photo', async ({ page }) => { await paper(page); await read(page, file('page-scan.pdf')); await expect(page.locator('.pick')).toHaveCount(22, { timeout: 25_000 }); });
test('corners can be marked by hand', async ({ page, hand }) => {
  await paper(page);
  // The scan is upright at 178 degrees; hide its corner squares.
  const { readFileSync } = await import('node:fs'), src = `data:image/jpeg;base64,${readFileSync(file('page-scan.jpg')).toString('base64')}`;
  const hidden = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.translate(i.width, i.height); x.rotate(Math.PI); x.drawImage(i, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; const w = i.width, h = i.height; for (const [a, b] of [[0, 0], [w * 0.8, 0], [w * 0.8, h * 0.885], [0, h * 0.885]]) x.fillRect(a, b, w * 0.2, h * 0.115); return { url: c.toDataURL('image/png'), w, h }; }, src);
  await read(page, { name: 'page.png', mimeType: 'image/png', buffer: Buffer.from(hidden.url.split(',')[1], 'base64') });
  await page.getByRole('button', { name: 'Mark the corners' }).click({ timeout: 25_000 }); await page.getByLabel('Which page is it?').selectOption('2');
  await page.waitForTimeout(400); // the window has slid in
  const box = (await page.locator('.cornerbox svg').boundingBox())!, dots = await page.locator('.cornerbox .dot').evaluateAll((e) => e.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as [number, number]; }));
  // Frame corners of the page, turned back by two degrees like the scan.
  const W = 1700, H = 2400, a = (-2 * Math.PI) / 180, at = ([x, y]: number[]): [number, number] => { const X = (x / 208) * W - W / 2, Y = (y / 278) * H - H / 2; return [box.x + ((X * Math.cos(a) - Y * Math.sin(a) + hidden.w / 2) / hidden.w) * box.width, box.y + ((X * Math.sin(a) + Y * Math.cos(a) + hidden.h / 2) / hidden.h) * box.height]; };
  for (const [i, c] of [[14, 14], [194, 14], [194, 264], [14, 264]].entries()) await hand.drag([dots[i], at(c)]);
  await page.getByRole('button', { name: 'Read this page' }).click();
  await expect(page.locator('.pick')).toHaveCount(22, { timeout: 25_000 });
});
test('trace one letter', async ({ page }) => {
  await blank(page); await tool(page, 'Edit'); await page.getByRole('button', { name: 'Trace a picture' }).click();
  await choose(page, page.getByRole('button', { name: 'Choose picture' }), file('letter-g.jpg')); await expect(page.locator('.traced svg')).toBeVisible({ timeout: 15_000 });
  await page.getByText('Keep the picture behind').click(); await page.getByRole('button', { name: 'Use this letter' }).click();
  await expect(page.locator('.canvas image').first()).toBeAttached(); const n = await page.locator('.canvas > svg:first-child .pt').count(); expect(n).toBeGreaterThan(12); expect(n).toBeLessThan(40);
});
test('letters on plain paper', async ({ page }) => {
  await paper(page); await page.getByRole('button', { name: 'Read letters without the template' }).click(); await choose(page, page.getByRole('button', { name: 'Choose picture' }), file('plain-paper.jpg'));
  await page.getByLabel('Type the letters').fill('ABCDEFG HIJKPQ'); await expect(page.getByText(/1 more shapes than letters/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Type the letters').fill('ABCDEFG HIJKPQR'); await expect(page.getByText('All 14 letters matched.')).toBeVisible(); await page.getByRole('button', { name: 'Add 14 letters' }).click();
  await expect(page.locator('.cell .glyph').first()).toBeVisible(); await tab(page, 'Finish'); await expect(page.getByText(/common characters are empty/)).toBeVisible();
});
