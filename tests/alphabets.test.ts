import { describe, expect, test } from 'vitest';
import { ALL_SETS, alphabets, charsOf, HEBREW, SetId, setsIn, switchSet } from '../src/core/charsets';
import { checkFont } from '../src/core/check';
import { buildFont } from '../src/core/font/export';
import { importFont } from '../src/core/font/import';
import { computeOutline } from '../src/core/geometry/outline';
import { addChars, creditsOf, isDrawn, newProject, parseProject, upgrade, withSets } from '../src/core/model/project';
import type { Project } from '../src/core/model/types';
import { full, starter } from './helpers';

const only = (...sets: SetId[]) => newProject('T', starter('heebo'), 'round', sets);
const has = (p: Project, text: string) => [...text].map((c) => !!p.glyphs[c]);
const reopen = (p: Project, f: 'otf' | 'ttf' = 'otf') => importFont(buildFont(p, f).data.buffer as ArrayBuffer, `x.${f}`);

describe('choosing alphabets', () => {
  test('a new font is English only', () => { const p = newProject('T'); expect(p.sets).toEqual(['english']); expect(has(p, 'Aé´ש1')).toEqual([true, false, false, false, true]); });
  test('Hebrew works without English, with numbers and punctuation', () => { const p = only('hebrew'); expect(has(p, 'ש1?“₪Aé')).toEqual([true, true, true, true, true, false, false]); expect(p.order[0]).toBe('א'); expect(p.order.every((c) => isDrawn(p, c))).toBe(true); });
  test('accented letters bring the letters they are built from', () => { expect(alphabets(['european'])).toEqual(['english', 'european']); expect(switchSet(['english', 'european', 'hebrew'], 'english', false)).toEqual(['hebrew']); const p = only('european'); expect(p.order.every((c) => isDrawn(p, c))).toBe(true); });
  test('a font never ends up without an alphabet', () => { const p = only('hebrew'); expect(withSets(p, [])).toBe(p); });
  test('every character is listed once', () => { for (const s of [['english'], ['hebrew'], ALL_SETS] as SetId[][]) { const c = charsOf(s); expect(new Set(c).size).toBe(c.length); } });
});
describe('changing alphabets later', () => {
  test('drawings are kept aside and come back', () => {
    const p = only('english', 'hebrew'), mine = { ...p.glyphs.ש, from: undefined, weight: 7 };
    p.glyphs.ש = mine;
    const off = withSets(p, ['english']);
    expect(off.glyphs.ש).toBeUndefined(); expect(off.order).not.toContain('ש'); expect(off.glyphs['1']).toBe(p.glyphs['1']);
    // Through a saved file as well.
    const back = withSets(parseProject(JSON.stringify(off)), ['english', 'hebrew']);
    expect(back.glyphs.ש.weight).toBe(7); expect(back.parked).toEqual({}); expect(back.order).toEqual(p.order);
  });
  test('letters that left are not exported, checked or credited', () => {
    const p = withSets(only('english', 'hebrew'), ['hebrew']);
    expect(buildFont(p, 'otf').chars.join('')).not.toMatch(/[A-Za-z]/);
    const q = { ...p, glyphs: Object.fromEntries(Object.entries(p.glyphs).map(([c, g]) => [c, { ...g, from: undefined }])) };
    expect(creditsOf(q)).toEqual([]);
  });
  test('own characters stay, with the letters they need', () => {
    const p = addChars(only('english', 'hebrew'), ['♥', 'é']);
    expect(has(p, '♥é´')).toEqual([true, true, true]);
    const q = withSets(p, ['hebrew']);
    expect(has(q, '♥é´ea')).toEqual([true, true, true, true, false]);
  });
  test('adding a single letter of an alphabet that was switched off brings its drawing back', () => { const p = withSets(only('english', 'hebrew'), ['english']); expect(isDrawn(addChars(p, ['ש']), 'ש')).toBe(true); });
});
describe('fonts with one alphabet', () => {
  test.each(['otf', 'ttf'] as const)('a Hebrew-only font with a Hebrew name exports and opens again (%s)', (f) => {
    const p = only('hebrew'); p.meta.family = 'הגופן שלי';
    const q = reopen(p, f);
    expect(q.sets).toEqual(['hebrew']); expect(q.meta.family).toBe('הגופן שלי');
    expect(HEBREW.every((c) => q.glyphs[c].contours.length)).toBe(true); expect(q.glyphs.A).toBeUndefined();
  });
  test('two Hebrew names never share an internal name', () => {
    const names = ['הגופן שלי', 'גופן אחר'].map((n) => { const p = only('hebrew'); p.meta.family = n; return new TextDecoder('latin1').decode(buildFont(p, 'otf').data).match(/Font[0-9A-Z]+-Regular/)?.[0]; });
    expect(names[0]).toBeTruthy(); expect(names[1]).toBeTruthy(); expect(names[0]).not.toBe(names[1]);
  });
  test('opened fonts get the alphabets they contain', () => { expect(reopen(only('english')).sets).toEqual(['english']); expect(reopen(full('heebo')).sets).toEqual(ALL_SETS); });
  test('the check only asks for the chosen alphabets', () => {
    const missing = (p: Project) => checkFont(p, (c) => computeOutline(p, c)).find((i) => i.id === 'missing')?.chars.join('') ?? '';
    expect(missing(only('hebrew'))).toBe(''); expect(missing(newProject('T', null, 'round', ['hebrew']))).toMatch(/א.*1/); expect(missing(newProject('T', null, 'round', ['hebrew']))).not.toMatch(/[A-Za-z]/);
  });
});
test('older projects keep the alphabets they used', () => {
  const old = (used: SetId[]): any => { const p: any = full('heebo'), keep = new Set(charsOf(used)); for (const g of Object.values<any>(p.glyphs)) if (!keep.has(g.char)) g.contours = []; delete p.sets; delete p.parked; return p; };
  expect(upgrade(old(['english'])).sets).toEqual(['english']); expect(upgrade(old(['english'])).glyphs.ש).toBeUndefined();
  expect(upgrade(old(['hebrew'])).sets).toEqual(['hebrew']);
  expect(parseProject(JSON.stringify(old(ALL_SETS))).sets).toEqual(ALL_SETS);
  expect(setsIn('Café')).toEqual(['english']);
});
