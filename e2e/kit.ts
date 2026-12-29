import { expect, Locator, Page, test as base } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const file = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
export type P = [number, number];
/** Draws with a finger on phones and with the mouse on computers. */
export class Hand {
  constructor(readonly page: Page, readonly touch: boolean) {}
  async drag(path: P[], o: { steps?: number } = {}) {
    const all: P[] = [path[0]];
    for (let i = 1; i < path.length; i++) for (let k = 1; k <= (o.steps ?? 4); k++) { const [a, b] = [path[i - 1], path[i]], t = k / (o.steps ?? 4); all.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    if (this.touch) {
      const c = await this.page.context().newCDPSession(this.page), send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: P) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
      await send('touchStart', all[0]);
      for (const p of all.slice(1)) { await send('touchMove', p); await this.frame(); }
      await send('touchEnd'); await c.detach();
    } else {
      await this.page.mouse.move(...all[0]); await this.page.mouse.down();
      for (const p of all.slice(1)) { await this.page.mouse.move(...p); await this.frame(); }
      await this.page.mouse.up();
    }
    await this.page.waitForTimeout(60);
  }
  tap(p: P) { return this.drag([p]); }
  private frame() { return this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))); }
}
export const test = base.extend<{ hand: Hand; quiet: void }>({
  hand: async ({ page, hasTouch }, use) => { await use(new Hand(page, !!hasTouch)); },
  // Every test also fails on errors that only show in the console.
  quiet: [async ({ page }, use) => { const bad: string[] = []; page.on('pageerror', (e) => bad.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) bad.push(m.text()); }); await use(); expect(bad).toEqual([]); }, { auto: true }],
});
export { expect };
export const choose = async (page: Page, button: Locator, files: string | string[] | { name: string; mimeType: string; buffer: Buffer }) => { const [f] = await Promise.all([page.waitForEvent('filechooser'), button.click()]); await f.setFiles(files); };
export const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
/** On the start screen: leaves exactly these alphabets switched on. */
export const pickSets = async (page: Page, want: string[]) => { for (const n of ['European languages', 'Hebrew', 'English']) { const b = page.getByRole('group', { name: 'Alphabets in your font' }).getByRole('button', { name: new RegExp(`^${n}`) }); if ((await b.getAttribute('aria-pressed') === 'true') !== want.includes(n)) await b.click(); } };
export const ready = async (page: Page, look = 'Clean', sets?: string[]) => { await page.goto('./'); if (sets) await pickSets(page, sets); await page.getByRole('button', { name: /Change a ready-made/ }).click(); await page.getByRole('button', { name: new RegExp(`^${look}`) }).click(); await expect(page.locator('.cell .glyph').first()).toBeVisible(); };
export const blank = async (page: Page) => { await page.goto('./'); await page.getByRole('button', { name: /Draw on screen/ }).click(); await expect(page.locator('.canvas .guide').first()).toBeAttached(); await expect(page.locator('.canvas .ghost')).toBeAttached(); };
export const tool = (page: Page, name: string) => page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name, exact: true }).click();
/** Middle of the drawing area, height of the lines, and pixels per unit. */
export const lines = (page: Page) => page.evaluate(() => { const b = document.querySelector('.canvas')!.getBoundingClientRect(), y = [...document.querySelectorAll('.canvas > svg:first-child .guide')].map((l) => +l.getAttribute('y1')! + b.y); return { cx: b.x + b.width / 2, cap: y[1], xh: y[2], base: y[3], unit: (y[3] - y[1]) / 700 }; });
export const points = (page: Page) => page.locator('.canvas > svg:first-child .pt');
export const spots = (page: Page, css: string): Promise<P[]> => page.evaluate((css) => { const c = document.querySelector('.canvas')!.getBoundingClientRect(); return [...document.querySelectorAll<SVGGraphicsElement>(`.canvas > svg:first-child ${css}`)].map((e) => { const r = e.getBBox(); return [r.x + r.width / 2 + c.x, r.y + r.height / 2 + c.y] as [number, number]; }); }, css);
