import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { choose, expect, ready, spots, tab, test } from './kit';

const get = async (page: import('@playwright/test').Page, name: string) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: new RegExp(`^${name}`) }).click()]); return { name: d.suggestedFilename(), data: readFileSync(await d.path()) }; };
test('change the look, download every format, and use the font', async ({ page }) => {
  await ready(page, 'Soft', ['English', 'European languages', 'Hebrew']); await tab(page, 'Style');
  const path = page.locator('.preview path').first(); await expect(path).toBeAttached(); const plain = await path.getAttribute('d');
  await page.getByRole('radio', { name: 'Bold' }).click(); await expect(path).not.toHaveAttribute('d', plain!);
  await page.getByLabel('Roundness').fill('30');
  await tab(page, 'Finish'); await expect(page.getByText('Your font is ready')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Test Hand'); await page.getByLabel('Style').selectOption('Bold');
  for (const [button, ext, magic] of [['Font for your devices', 'otf', 'OTTO'], ['Older programs', 'ttf', '\0\x01\0\0'], ['Websites', 'woff2', 'wOF2']]) {
    const f = await get(page, button);
    expect(f.name).toBe(`Test Hand Bold.${ext}`);
    expect(f.data.subarray(0, 4).toString('latin1')).toBe(magic);
    const seen = await page.evaluate(async (b64) => { const face = new FontFace('Fresh', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); document.fonts.add(await face.load()); const x = document.createElement('canvas').getContext('2d')!; const w = (font: string, t: string) => { x.font = font; return x.measureText(t).width; }; return ['Hamburg', 'é', 'שלום'].map((t) => w('40px Fresh, monospace', t) !== w('40px monospace', t)); }, f.data.toString('base64'));
    expect(seen).toEqual([true, true, true]);
  }
});
test('apply the style to the drawings', async ({ page }) => {
  await ready(page, 'Line letters'); await tab(page, 'Style'); await page.getByRole('radio', { name: 'Bold' }).click();
  await page.waitForTimeout(300); await page.getByRole('button', { name: 'Apply to the drawings' }).click();
  await expect(page.getByText('now part of the drawings')).toBeVisible(); await expect(page.getByRole('radio', { name: 'As drawn' })).toBeChecked();
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(page.getByRole('radio', { name: 'Bold' })).toBeChecked();
});
test('spacing: a pair and the sides of a letter', async ({ page, isMobile }) => {
  await ready(page); await tab(page, 'Try it'); await page.getByLabel('Your text').fill('AVo');
  await expect(page.locator('.preview .hit.gap')).toHaveCount(2);
  const x = () => page.locator('.preview svg > g > g').nth(1).getAttribute('transform'), old = await x(), gap = (await page.locator('.preview .hit.gap').first().boundingBox())!;
  if (isMobile) await page.touchscreen.tap(gap.x + gap.width / 2, gap.y + gap.height / 2); else await page.mouse.click(gap.x + gap.width / 2, gap.y + gap.height / 2);
  await expect(page.getByRole('heading', { name: 'Space between A and V' })).toBeVisible();
  await page.getByLabel('Distance').fill('120'); await expect.poll(x).not.toBe(old);
  await page.getByRole('button', { name: 'Reset' }).click(); await expect.poll(x).toBe(old);
  await page.locator('.preview .hit:not(.gap)').nth(2).click({ position: { x: 14, y: 20 } });
  await expect(page.getByRole('heading', { name: 'Space around o' })).toBeVisible(); await page.getByLabel('Left side').fill('150');
  await expect(page.getByLabel('Left side')).toHaveValue('150');
});
test('fonts: name, copy, delete, bring back, backup', async ({ page }) => {
  await ready(page); await page.getByTitle('Rename this font').click(); await page.getByLabel('Font name').fill('Sunny'); await page.getByRole('button', { name: 'Save name' }).click();
  await tab(page, 'Finish'); const backup = await get(page, 'Backup'); expect(backup.name).toBe('Sunny.beezier');
  await expect(page.getByText('Saved on this device')).toBeVisible(); await page.getByRole('button', { name: 'All fonts' }).click();
  const card = page.locator('.fontcard'); await expect(card).toHaveCount(1); await expect(card.locator('.sample path')).toBeAttached();
  await page.getByRole('button', { name: 'More for Sunny' }).click(); await page.getByRole('button', { name: 'Make a copy' }).click(); await expect(card).toHaveCount(2);
  await page.getByRole('button', { name: 'More for Sunny copy' }).click(); await page.getByRole('button', { name: 'Delete' }).click(); await expect(card).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(card).toHaveCount(2);
  await choose(page, page.getByRole('button', { name: 'Choose file' }), { name: 'x.beezier', mimeType: 'application/json', buffer: backup.data }); await expect(page.locator('.cell .glyph').first()).toBeVisible();
  await page.reload(); await expect(page.locator('.cell .glyph').first()).toBeVisible();
  await page.goto('./'); await choose(page, page.getByRole('button', { name: 'Choose file' }), { name: 'x.otf', mimeType: 'font/otf', buffer: Buffer.from('nonsense') }); await expect(page.getByText(/could not be read/)).toBeVisible();
});
test('add a character and fill it from a ready-made alphabet', async ({ page }) => {
  await ready(page); await page.getByRole('button', { name: 'Add', exact: true }).click(); await page.getByLabel('Type or paste them here').fill('♥A'); await page.getByRole('button', { name: 'Add 1' }).click();
  await expect(page.locator('.who b')).toHaveText('♥'); await page.getByRole('button', { name: 'All letters' }).click(); await expect(page.getByText('Your own characters').first()).toBeVisible();
});
test('works without a connection once opened', async ({ page, context }) => {
  await page.goto('./'); await page.evaluate(() => navigator.serviceWorker.ready); await expect.poll(() => page.evaluate(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n; }), { timeout: 15_000 }).toBeGreaterThan(25);
  await context.setOffline(true); await ready(page, 'Handwritten'); await tab(page, 'Finish');
  expect((await get(page, 'Websites')).data.length).toBeGreaterThan(5000);
});
for (const mode of ['light', 'dark'] as const) test(`accessibility of every screen, ${mode}`, async ({ page }) => {
  const check = async (where: string) => { await page.waitForTimeout(350); const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze(); expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([]); };
  await page.emulateMedia({ colorScheme: mode }); await page.goto('./'); await check(`${mode} home`); await ready(page, 'Clean', ['English', 'Hebrew']); await check(`${mode} letters`);
  for (const t of ['Style', 'Try it', 'Paper', 'Finish']) { await tab(page, t); await check(`${mode} ${t}`); }
  await tab(page, 'Letters'); await page.locator('.cell').first().click(); await expect(page.locator('.canvas .pt').first()).toBeVisible(); await check(`${mode} edit`);
  await page.getByRole('button', { name: 'Change the preview' }).click(); await check(`${mode} preview words`); await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Guide lines' }).click(); await page.getByRole('button', { name: 'Add an upright line' }).click(); await check(`${mode} guides`);
  void spots;
});
test('phones keep the names of saved files, and changed names still open', async ({ page }) => {
  // Android adds ".ttf" to "My Font.otf" when the file is announced as a font, and ".json" to a backup announced as JSON.
  await page.addInitScript(() => { const make = URL.createObjectURL.bind(URL), types: string[] = ((window as any).types = []); URL.createObjectURL = (b: Blob) => { types.push(b.type); return make(b); }; });
  await ready(page); await tab(page, 'Finish'); await page.evaluate(() => { (window as any).types.length = 0; });
  const font = await get(page, 'Font for your devices'), backup = await get(page, 'Backup');
  expect(font.name).toBe('My Font.otf'); expect(font.data.subarray(0, 4).toString()).toBe('OTTO');
  expect(await page.evaluate(() => (window as any).types)).toEqual(['application/octet-stream', 'application/octet-stream']);
  for (const f of [{ name: 'My Font.beezier.bin', buffer: backup.data }, { name: 'My_Font.otf.ttf', buffer: font.data }]) { await page.goto('./'); await choose(page, page.getByRole('button', { name: 'Choose file' }), { ...f, mimeType: '' }); await expect(page.locator('.cell .glyph').first()).toBeVisible(); }
});
