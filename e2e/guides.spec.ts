import { blank, expect, lines, P, points, ready, spots, test, tool } from './kit';

const last = async (page: Parameters<typeof points>[0]) => (await spots(page, '.pt.on'))[0];
test('a curve can end in a corner while drawing', async ({ page, hand }) => {
  await blank(page); await tool(page, 'Line');
  const { cx, cap, xh, base } = await lines(page), a: P = [cx - 70, base - 20], b: P = [cx, xh - 4], c: P = [cx + 70, base - 20], kind = (name: string) => page.getByRole('radio', { name, exact: true }), knobs = page.locator('.canvas > svg:first-child .knob');
  await hand.tap(a); await hand.drag([b, [cx + 40, b[1]]]);
  await expect(kind('Curve')).toBeChecked(); await expect(knobs).toHaveCount(2); await expect(page.getByText('The next side curves on from here')).toBeVisible();
  const before = (await spots(page, '.knob')).sort((x, y) => x[0] - y[0])[0];
  await kind('Corner').click();
  await expect(kind('Corner')).toBeChecked(); await expect(knobs).toHaveCount(1);
  // The curve into the point is untouched, and the next side is straight.
  expect(Math.abs((await spots(page, '.knob'))[0][0] - before[0])).toBeLessThan(1);
  await hand.tap(c); await expect(points(page)).toHaveCount(3); await expect(knobs).toHaveCount(0);
  await expect.poll(() => page.locator('.canvas > svg:first-child .src').getAttribute('d')).toMatch(/^M[^CL]*C[^CL]*(L|C)[^CL]*$/);
  // Tapping the last point breaks its curve too, and only the second tap ends the line.
  await hand.drag([[cx + 20, cap + 20], [cx - 20, cap + 20]]); await expect(knobs).toHaveCount(2);
  await hand.tap([cx + 20, cap + 20]); await expect(knobs).toHaveCount(1); await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await hand.tap([cx + 20, cap + 20]); await expect(page.getByRole('heading', { name: 'Line' })).toBeVisible(); await expect(points(page)).toHaveCount(4);
  // Later: the sides of the corner can be switched one by one.
  await tool(page, 'Edit'); await hand.tap(b);
  const after = page.getByRole('button', { name: 'Curve after' });
  await expect(page.getByRole('button', { name: 'Curve before' })).toHaveAttribute('aria-pressed', 'true'); await expect(after).toHaveAttribute('aria-pressed', 'false');
  await after.click(); await expect(knobs).toHaveCount(2); await kind('Straight').click(); await expect(knobs).toHaveCount(0);
});
test('Alt breaks a curve while it is pulled', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a keyboard');
  await blank(page); await tool(page, 'Pen');
  const { cx, xh, base } = await lines(page), m = page.mouse;
  await m.click(cx - 90, base - 10); await m.move(cx, xh + 20); await m.down(); await m.move(cx + 60, xh + 20, { steps: 4 }); await page.waitForTimeout(80);
  const before = (await spots(page, '.knob')).sort((x, y) => x[0] - y[0])[0];
  await page.keyboard.down('Alt'); await m.move(cx + 40, xh + 120, { steps: 4 }); await page.waitForTimeout(80); await m.up(); await page.keyboard.up('Alt');
  const k = (await spots(page, '.knob')).sort((x, y) => x[0] - y[0]);
  expect(Math.hypot(k[0][0] - before[0], k[0][1] - before[1])).toBeLessThan(1.5); expect(Math.hypot(k[1][0] - cx - 40, k[1][1] - xh - 120)).toBeLessThan(2);
  await expect(page.getByRole('radio', { name: 'Corner' })).toBeChecked();
});
test('the preview shows the words of the user', async ({ page }) => {
  await ready(page); const words = page.locator('.context .words'); await page.evaluate(() => { location.hash = location.hash.replace('letters', 'edit/i'); });
  await expect(words).toHaveAttribute('data-text', 'ninoio');
  await page.getByRole('button', { name: 'Change the preview' }).click();
  await expect(page.getByLabel('Your words')).toBeFocused(); await page.keyboard.type('Beezier'); await page.getByRole('radio', { name: 'Large' }).click(); await page.getByRole('button', { name: 'Done' }).click();
  await expect(words).toHaveAttribute('data-text', 'Beezier'); await expect(words.locator('path')).toHaveCount(7); await expect(page.locator('.context.large')).toBeVisible();
  // It stays for the next letters and after opening the app again. Letters outside the word are automatic.
  await page.getByRole('button', { name: 'Next letter' }).click(); await expect(words).toHaveAttribute('data-text', 'njnojo');
  await page.waitForTimeout(1200); await page.reload(); await page.goBack(); await page.goForward(); await page.getByRole('button', { name: 'Previous letter' }).click(); await expect(words).toHaveAttribute('data-text', 'Beezier');
  // A letter that is not drawn yet keeps its place in the word.
  await page.getByRole('button', { name: 'Clear' }).click(); await expect(words.locator('path')).toHaveCount(6); await expect(words.locator('text')).toHaveText('i');
  await page.getByRole('button', { name: 'View options' }).click(); await page.getByRole('button', { name: /Preview in the corner/ }).click(); await page.getByRole('radio', { name: 'Off' }).click(); await page.getByRole('button', { name: 'Done' }).click();
  await expect(words).toHaveCount(0);
});
test('own guide lines: add, drag, snap, name, one letter only', async ({ page, hand }) => {
  await blank(page); const l = await lines(page), guides = page.getByRole('button', { name: 'Guide lines' }), own = page.locator('.canvas > svg:first-child .guide.own'), Y = async (n = 0) => +(await own.nth(n).getAttribute('y1'))!, top = (await page.locator('.canvas').boundingBox())!.y;
  await guides.click(); await expect(guides).toHaveAttribute('aria-pressed', 'true'); await page.getByRole('button', { name: 'Add a level line' }).click();
  const height = page.getByLabel('Height', { exact: true }); await expect(height).toHaveValue('250'); await expect(own).toHaveCount(1);
  // Drag it on the drawing, then set the exact number.
  const y0 = top + (await Y()); await hand.drag([[l.cx, y0], [l.cx, y0 - 60 * l.unit]]); expect(Math.abs(+(await height.inputValue()) - 310)).toBeLessThan(4);
  await height.fill('300'); await page.getByRole('button', { name: 'Height: more' }).click(); await expect(height).toHaveValue('301'); await height.fill('300'); await expect.poll(async () => Math.abs(top + (await Y()) - (l.base - 300 * l.unit))).toBeLessThan(1);
  await page.getByLabel('Name of this line').fill('Crossbar'); await expect(page.locator('.canvas .guide-name.own').first()).toHaveText('Crossbar');
  // The baseline stays; the other heights can move and count for the font.
  await hand.drag([[l.cx, l.xh], [l.cx, l.xh - 40 * l.unit]]); await expect(page.getByRole('button', { name: 'Small letters' })).toHaveAttribute('aria-pressed', 'true'); expect(Math.abs(+(await height.inputValue()) - 540)).toBeLessThan(4);
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(height).toHaveValue('500');
  await page.getByRole('button', { name: 'Crossbar' }).click(); await page.getByRole('radio', { name: 'Every letter' }).click();
  // A point put down close to the line lands on it, also in the next letter.
  await page.getByRole('button', { name: 'Next letter' }).click(); await expect(own).toHaveCount(1); await expect(guides).toHaveAttribute('aria-pressed', 'true');
  await tool(page, 'Pen'); await expect(guides).toHaveAttribute('aria-pressed', 'false'); const m = await lines(page), line = top + (await Y()); await hand.tap([m.cx - 60, line + 5]);
  expect(Math.abs((await last(page))[1] - line)).toBeLessThan(0.8);
  await guides.click(); await page.getByRole('button', { name: 'Crossbar' }).click(); await page.getByRole('radio', { name: /^Only/ }).click();
  await page.getByRole('button', { name: 'Previous letter' }).click(); await expect(own).toHaveCount(0); await page.getByRole('button', { name: 'Next letter' }).click(); await expect(own).toHaveCount(1);
  await page.getByRole('switch', { name: 'Show my lines' }).click({ force: true }); await expect(own).toHaveCount(0); await page.getByRole('switch', { name: 'Show my lines' }).click({ force: true });
  await page.getByRole('button', { name: 'Add an upright line' }).click(); await page.getByLabel('Slant').fill('12'); await expect(own).toHaveCount(2); expect(Math.abs(+(await own.nth(1).getAttribute('x1'))! - +(await own.nth(1).getAttribute('x2'))!)).toBeGreaterThan(40);
  await page.getByRole('button', { name: 'Delete' }).click(); await expect(own).toHaveCount(1);
  await page.locator('.panel').getByRole('button', { name: 'Done' }).click(); await expect(guides).toHaveAttribute('aria-pressed', 'false');
});
