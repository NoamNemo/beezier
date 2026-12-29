import { choose, expect, file, pickSets, ready, tab, test } from './kit';

const row = (page: import('@playwright/test').Page, name: RegExp) => page.locator('.prints').getByRole('button', { name });
test('a new font is English only, and needs at least one alphabet', async ({ page }) => {
  await page.goto('./');
  const button = (n: string) => page.getByRole('group', { name: 'Alphabets in your font' }).getByRole('button', { name: new RegExp(`^${n}`) });
  await expect(button('English')).toHaveAttribute('aria-pressed', 'true'); await expect(button('Hebrew')).toHaveAttribute('aria-pressed', 'false'); await expect(button('European')).toHaveAttribute('aria-pressed', 'false');
  await button('English').click(); await expect(page.getByText('Pick at least one alphabet to start.')).toBeVisible(); await expect(page.getByRole('button', { name: /Draw on screen/ })).toBeDisabled();
  await button('European').click(); await expect(button('English')).toHaveAttribute('aria-pressed', 'true');
  await button('European').click(); await page.getByRole('button', { name: /Draw on screen/ }).click(); await expect(page.locator('.who b')).toHaveText('a');
  await page.getByRole('button', { name: 'All letters' }).click(); await expect(page.getByRole('heading', { name: 'Capitals' })).toBeVisible(); await expect(page.getByRole('heading', { name: /Hebrew|Accent/ })).toHaveCount(0);
});
test('a Hebrew-only font from start to file', async ({ page }) => {
  await ready(page, 'Classic', ['Hebrew']);
  await expect(page.getByRole('button', { name: 'Capital A', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: 'Hebrew Shin' }).locator('.glyph')).toBeVisible(); await expect(page.getByRole('button', { name: 'Number 1' }).locator('.glyph')).toBeVisible();
  await tab(page, 'Try it'); await expect(page.getByLabel('Your text')).toHaveValue(/דג סקרן/); await expect(page.getByRole('button', { name: 'Capitals' })).toHaveCount(0);
  await page.getByLabel('Your text').fill('שלום Hi'); await expect(page.getByText('Not in your font yet: H i')).toBeVisible();
  await tab(page, 'Paper'); await expect(row(page, /^Save/)).toHaveCount(1);
  const [pdf] = await Promise.all([page.waitForEvent('download'), row(page, /3 pages: Hebrew/).click()]); expect(pdf.suggestedFilename()).toBe('My Font template Hebrew.pdf');
  await tab(page, 'Finish'); await expect(page.getByText('Your font is ready')).toBeVisible(); await expect(page.getByText(/characters? (is|are) empty/)).toHaveCount(0);
  const [font] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Font for your devices/ }).click()]); expect(font.suggestedFilename()).toBe('My Font.otf');
});
test('add an alphabet later, take it out, and get the drawings back', async ({ page }) => {
  await ready(page, 'Soft');
  const open = () => page.getByRole('button', { name: 'Alphabets' }).click(), sheet = page.getByRole('dialog'), flip = (n: string) => sheet.locator('.switch', { hasText: n }).first().click(), save = () => sheet.getByRole('button', { name: 'Save' }).click();
  await open(); await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled(); await flip('Hebrew'); await expect(sheet.getByRole('switch', { name: /ready-made letters/ })).toBeChecked(); await save();
  await expect(page.getByText('Your font now has English and Hebrew.')).toBeVisible(); const shin = page.getByRole('button', { name: 'Hebrew Shin' }); await expect(shin.locator('.glyph')).toBeVisible();
  await tab(page, 'Paper'); await expect(row(page, /3 pages: English/)).toBeVisible(); await expect(row(page, /1 page: Hebrew/)).toBeVisible();
  await tab(page, 'Letters'); await open(); await flip('English'); await expect(sheet.getByText(/drawn characters leave the font/)).toBeVisible(); await flip('Hebrew'); await expect(sheet.getByText('at least one alphabet')).toBeVisible(); await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled(); await flip('Hebrew'); await save();
  await expect(page.getByRole('button', { name: 'Capital A', exact: true })).toHaveCount(0);
  await open(); await flip('English'); await expect(sheet.getByText(/earlier drawings come back/)).toBeVisible(); await save(); await expect(page.getByRole('button', { name: 'Capital A', exact: true }).locator('.glyph')).toBeVisible();
});
test('undo while editing a letter that disappears', async ({ page }) => {
  await ready(page); await page.getByRole('button', { name: 'Add', exact: true }).click(); await page.getByLabel('Type or paste them here').fill('é'); await page.getByRole('button', { name: 'Add 1' }).click();
  await expect(page.locator('.who b')).toHaveText('é'); await expect(page.getByText(/Draw Acute accent first/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click(); await expect(page.getByRole('heading', { name: 'Capitals' })).toBeVisible();
});
test('a page of another alphabet adds that alphabet', async ({ page }) => {
  await page.goto('./'); await pickSets(page, ['Hebrew']); await page.getByRole('button', { name: /Write on paper/ }).click();
  await choose(page, page.getByRole('button', { name: 'Choose files' }), file('page-scan.jpg')); await expect(page.locator('.pick')).toHaveCount(22, { timeout: 25_000 });
  await page.getByRole('button', { name: 'Add 22 letters to my font' }).click(); await expect(page.getByText('22 letters added. Your font now has English and Hebrew.')).toBeVisible();
});
