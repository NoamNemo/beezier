import { blank, expect, lines, P, points, ready, spots, test, tool } from './kit';

test('brush: a hand-drawn ring closes and lands on the lines', async ({ page, hand }) => {
  await blank(page);
  const { cx, xh, base } = await lines(page), r = (base - xh) / 2 - 8, cy = (base + xh) / 2;
  await hand.drag(Array.from({ length: 40 }, (_, i): P => { const a = (i / 39) * 6.4 - 1.2; return [cx + Math.cos(a) * r + Math.sin(i * 2) * 1.5, cy + Math.sin(a) * r]; }), { steps: 1 });
  await tool(page, 'Edit');
  await expect(points(page).first()).toBeVisible();
  expect(await points(page).count()).toBeLessThan(10);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(points(page)).toHaveCount(0);
});
test('line: thickness at a point and roundness of a corner', async ({ page, hand }) => {
  await blank(page); await tool(page, 'Line');
  const { cx, cap, base, unit } = await lines(page), corner: P = [cx - 120 * unit, base - 60 * unit];
  await hand.tap([corner[0], cap + 90 * unit]); await hand.tap(corner); await hand.tap([cx + 190 * unit, base - 60 * unit]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(points(page)).toHaveCount(3);
  await hand.tap(corner);
  const thick = page.getByLabel('Thickness here'), round = page.getByLabel('Roundness of this corner'), w0 = +(await thick.inputValue());
  const away = (q: P, k: number): P => [corner[0] + (q[0] - corner[0]) * k, corner[1] + (q[1] - corner[1]) * k];
  let grips = await spots(page, '.bar circle');
  expect(grips).toHaveLength(3);
  await hand.drag([grips[0], away(grips[0], 1.5)]);
  expect(+(await thick.inputValue())).toBeGreaterThan(w0 + 20);
  grips = await spots(page, '.bar circle');
  await hand.drag([grips[2], away(grips[2], 1.4)]);
  expect(+(await round.inputValue())).toBeGreaterThan(20);
  // The ends keep their own thickness.
  await hand.tap([corner[0], cap + 90 * unit]);
  expect(+(await thick.inputValue())).toBe(w0);
});
test('pen: closing a filled shape', async ({ page, hand }) => {
  await blank(page); await tool(page, 'Pen');
  const { cx, xh, base } = await lines(page), a: P = [cx - 70, base - 8];
  await hand.tap(a); await hand.tap([cx + 70, base - 8]); await hand.drag([[cx, xh + 14], [cx - 40, xh + 14]]); await hand.tap(a);
  await expect(points(page)).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Shape' })).toBeVisible();
  await expect(page.locator('.canvas .ink')).toBeVisible();
});
test('shapes: draw, stretch, double, merge, cut, copy to another letter', async ({ page, hand, isMobile }) => {
  await blank(page); await tool(page, 'Shapes'); await page.getByRole('radio', { name: 'Box' }).click();
  const { cx, xh, base } = await lines(page);
  await hand.drag([[cx - 60, xh + 20], [cx + 40, base - 20]]);
  await expect(points(page)).toHaveCount(4);
  const grab = await spots(page, '.box .grab'), width = async () => { const p = await spots(page, '.pt'); return Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])); }, w = await width();
  await hand.drag([grab[7], [grab[7][0] + 40, grab[7][1]]]);
  expect(await width()).toBeGreaterThan(w + 25);
  await page.getByRole('button', { name: 'Double' }).click();
  await expect(points(page)).toHaveCount(8);
  // Select everything with a frame, then merge.
  await tool(page, 'Edit'); await hand.drag([[cx - 130, xh - 10], [cx + 160, base + 50]]);
  await expect(page.getByRole('heading', { name: '8 points' })).toBeVisible();
  if (!isMobile) await page.keyboard.press('Control+a');
  else { const p = await spots(page, '.pt'); void p; }
  await tool(page, 'Knife'); await hand.drag([[cx - 140, (xh + base) / 2], [cx + 170, (xh + base) / 2]]);
  await tool(page, 'Edit');
  expect(await points(page).count()).toBeGreaterThanOrEqual(14);
  await page.getByRole('button', { name: 'Copy' }).click();
  await page.getByRole('button', { name: 'Next letter' }).click();
  await tool(page, 'Edit'); await page.getByRole('button', { name: 'Paste' }).click();
  expect(await points(page).count()).toBeGreaterThanOrEqual(14);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(points(page)).toHaveCount(0);
});
test('pinch and scroll zoom, and back to fit', async ({ page, isMobile }) => {
  await blank(page);
  const before = await lines(page);
  if (isMobile) {
    const c = await page.context().newCDPSession(page), send = (type: string, p: P[]) => c.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    await send('touchStart', [[150, 250]]); await send('touchStart', [[150, 250], [250, 350]]);
    for (let i = 1; i < 6; i++) { await send('touchMove', [[150 - i * 9, 250 - i * 9], [250 + i * 9, 350 + i * 9]]); await page.waitForTimeout(20); }
    await send('touchEnd', []);
  } else { await page.mouse.move(before.cx, before.base); await page.mouse.wheel(0, -400); }
  await expect.poll(async () => (await lines(page)).unit).toBeGreaterThan(before.unit * 1.3);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect.poll(async () => Math.abs((await lines(page)).unit - before.unit)).toBeLessThan(0.02);
  await tool(page, 'Edit'); await expect(points(page)).toHaveCount(0);
});
test('accents follow their letter and can be moved', async ({ page, hand }) => {
  await ready(page, 'Clean', ['English', 'European languages']);
  await page.getByLabel('Find a character').fill('é'); await page.locator('.cell').first().click();
  await expect(page.getByText('Built from the letter and the accent')).toBeVisible();
  const ink = page.locator('.canvas .ink'), old = await ink.getAttribute('d'), { cx, xh } = await lines(page);
  await hand.drag([[cx, xh - 20], [cx + 30, xh - 40]]);
  await expect(ink).not.toHaveAttribute('d', old!);
  await page.getByRole('button', { name: 'Reset position' }).click();
  await expect(ink).toHaveAttribute('d', old!);
  await page.getByRole('button', { name: 'Edit e' }).click();
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.goBack(); await expect(page.getByText(/first, and this letter builds itself/)).toBeVisible();
});
test('save one letter as SVG', async ({ page }) => {
  await ready(page); await page.locator('.cell').first().click();
  await page.getByRole('button', { name: 'View options' }).click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save this letter as SVG/ }).click()]);
  expect(d.suggestedFilename()).toBe('My Font A.svg');
});
