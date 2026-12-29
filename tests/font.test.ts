import { expect, test } from 'vitest';
import { buildFont, safeName } from '../src/core/font/export';
import { importFont } from '../src/core/font/import';
import { fromWoff2, toWoff2 } from '../src/core/font/woff2';
import { computeOutline } from '../src/core/geometry/outline';
import { newProject } from '../src/core/model/project';
import { overlap } from './raster';
import { full } from './helpers';

const project = () => { const p = full('rubik', 'My Test Font'); p.meta.designer = 'Someone'; return p; };
test.each(['otf', 'ttf'] as const)('%s keeps every shape, width and name', (format) => {
  const p = project(), f = buildFont(p, format), q = importFont(f.data.slice().buffer as ArrayBuffer, 'x');
  expect(q.meta.family).toBe('My Test Font');
  for (const c of [...'AgQ&@8éŐשלםß']) {
    const a = computeOutline(p, c), b = computeOutline({ ...q, style: { ...q.style } }, c);
    expect(overlap(a.contours, b.contours), c).toBeGreaterThan(0.98);
    expect(Math.abs(a.advance - b.advance), c).toBeLessThanOrEqual(1);
  }
});
test('woff2 unpacks to the same size and names', async () => {
  const f = buildFont(project(), 'ttf'), z = await toWoff2(f.data), again = await toWoff2(f.data);
  expect(z.length).toBeLessThan(f.data.length * 0.5);
  expect(again).toEqual(z);
  const q = importFont((await fromWoff2(z)).buffer as ArrayBuffer, 'x');
  expect(q.meta.family).toBe('My Test Font'); expect(Object.values(q.glyphs).filter((g) => g.contours.length).length).toBe(337);
});
test('a font based on an open source font keeps its licence and credit', () => {
  const p = project(); p.meta.license = 'personal';
  const text = new TextDecoder('utf-16be').decode(buildFont(p, 'otf').data) + new TextDecoder('utf-16be').decode(buildFont(p, 'otf').data.slice(1));
  expect(text).toContain('The Rubik Project Authors'); expect(text).toContain('SIL Open Font License'); expect(text).not.toContain('personal use');
});
test('an empty project explains itself', () => expect(() => buildFont(newProject('E'), 'otf')).toThrow(/at least one letter/));
test('unreadable files explain themselves', () => expect(() => importFont(new ArrayBuffer(40), 'a.ttf')).toThrow(/could not be read/));
test('file names are safe', () => { expect(safeName('Été/../x')).toBe('Etex'); expect(safeName('פונט')).toMatch(/^Font[0-9A-Z]+$/); });
