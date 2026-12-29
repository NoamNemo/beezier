import type { Component } from '../model/types';

export const LATIN_UPPER = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
export const LATIN_LOWER = [...'abcdefghijklmnopqrstuvwxyz'];
export const DIGITS = [...'0123456789'];
export const PUNCT = [...'.,:;!?\'"-_()[]{}/\\|@#$%&*+=<>^~`'];
export const SYMBOLS = [...'‘’“”–—…•€£©®°×'];
/** Symbols that come with the European alphabet. */
export const MORE_SYMBOLS = [...'«»‹›¡¿¥÷·'];
export const ACCENTS = [...'´ˋˆ˜¨˚ˇ¯˘˙˝¸˛'];
export const SPECIAL = [...'ßæœÆŒøØðÐþÞłŁđ'];
export const HEBREW = [...'אבגדהוזחטיכךלמםנןסעפףצץקרשת'];
export const HEBREW_PUNCT = [...'־׳״₪'];

export type SetId = 'english' | 'european' | 'hebrew';
/** An alphabet that a font can have. `needs`: its letters are built from another one. */
export interface Alphabet { id: SetId; title: string; mark: string; needs?: SetId }
export const ALPHABETS: Alphabet[] = [
  { id: 'english', title: 'English', mark: 'Aa' },
  { id: 'european', title: 'European languages', mark: 'éñ', needs: 'english' },
  { id: 'hebrew', title: 'Hebrew', mark: 'אב' },
];
export const DEFAULT_SETS: SetId[] = ['english'];
export const alphabet = (id: SetId) => ALPHABETS.find((a) => a.id === id)!;
/** Puts alphabets in a fixed order and adds the ones they are built on. */
export function alphabets(ids: Iterable<string>): SetId[] {
  const want = new Set(ids);
  for (const a of ALPHABETS) if (a.needs && want.has(a.id)) want.add(a.needs);
  return ALPHABETS.map((a) => a.id).filter((id) => want.has(id));
}
/** Switches one alphabet; whatever is built on it goes with it. */
export const switchSet = (sets: SetId[], id: SetId, on: boolean): SetId[] => (on ? alphabets([...sets, id]) : sets.filter((x) => x !== id && alphabet(x).needs !== id));

export interface Group { id: string; title: string; chars: string[]; hint?: string; /** Alphabets that include these characters. */ sets: SetId[] }

/** Combining mark -> spacing accent that the user draws. */
const MARKS: Record<string, string> = {
  '\u0301': '´', '\u0300': 'ˋ', '\u0302': 'ˆ', '\u0303': '˜', '\u0308': '¨', '\u030a': '˚', '\u030c': 'ˇ',
  '\u0304': '¯', '\u0306': '˘', '\u0307': '˙', '\u030b': '˝', '\u0327': '¸', '\u0328': '˛',
};
const COMPOSED = [...('ÀÁÂÃÄÅĀĂĄÇĆĈĊČĎÈÉÊËĒĔĖĘĚĜĞĠĢĤÌÍÎÏĨĪĬĮİĴĶĹĻÑŃŅŇÒÓÔÕÖŌŎŐŔŖŘŚŜŞŠŢŤÙÚÛÜŨŪŬŮŰŲŴÝŶŸŹŻŽȘȚ' +
  'àáâãäåāăąçćĉċčèéêëēĕėęěĝğġĥìíîïĩīĭįĵķĺļñńņňòóôõöōŏőŕŗřśŝşšţùúûüũūŭůűųŵýŷÿźżžșț')];
const HEB_FINAL = 'ךםןףץ';

export function decompose(char: string): Component[] | null {
  if (char === 'ı') return [{ char: 'i', dx: 0, dy: 0, role: 'base', stripDot: true }];
  // Two different letters that look exactly the same.
  if (char === 'Đ') return [{ char: 'Ð', dx: 0, dy: 0, role: 'base' }];
  const d = [...char.normalize('NFD')].map((c) => (c === '\u0326' ? '\u0327' : c));
  if (d.length !== 2 || !MARKS[d[1]]) return null;
  const mark = MARKS[d[1]], bottom = '¸˛'.includes(mark);
  return [
    { char: d[0], dx: 0, dy: 0, role: 'base', ...('ij'.includes(d[0]) && !bottom ? { stripDot: true } : {}) },
    { char: mark, dx: 0, dy: 0, role: bottom ? 'mark-bottom' : 'mark-top' },
  ];
}
export const ACCENTED = ['ı', 'Đ', ...COMPOSED.filter((c) => decompose(c))];

const BOTH: SetId[] = ['english', 'hebrew'];
export const GROUPS: Group[] = [
  { id: 'upper', title: 'Capitals', chars: LATIN_UPPER, sets: ['english'] },
  { id: 'lower', title: 'Small letters', chars: LATIN_LOWER, sets: ['english'] },
  { id: 'hebrew', title: 'Hebrew letters', chars: [...HEBREW, ...HEBREW_PUNCT], sets: ['hebrew'] },
  { id: 'digits', title: 'Numbers', chars: DIGITS, sets: BOTH },
  { id: 'punct', title: 'Punctuation', chars: PUNCT, sets: BOTH },
  { id: 'typo', title: 'Symbols & quotes', chars: SYMBOLS, sets: BOTH },
  { id: 'marks', title: 'Accent marks', chars: ACCENTS, hint: 'Draw each accent once. Accented letters are built from them for you.', sets: ['european'] },
  { id: 'accented', title: 'Accented letters', chars: ACCENTED, hint: 'These follow your base letters and accent marks automatically.', sets: ['european'] },
  { id: 'special', title: 'More European letters', chars: SPECIAL, sets: ['european'] },
  { id: 'more', title: 'More symbols', chars: MORE_SYMBOLS, sets: ['european'] },
];
export const groupsOf = (sets: readonly SetId[]) => GROUPS.filter((g) => g.sets.some((s) => sets.includes(s)));
export const charsOf = (sets: readonly SetId[]) => groupsOf(sets).flatMap((g) => g.chars);
export const ALL_SETS: SetId[] = ALPHABETS.map((a) => a.id);
export const DEFAULT_ORDER = charsOf(ALL_SETS);
const EUROPEAN = new Set([...ACCENTED, ...SPECIAL, ...ACCENTS]);
/** The alphabets that a collection of drawn characters belongs to. A few accents alone do not make a European font. */
export function setsIn(chars: Iterable<string>): SetId[] {
  const cs = [...chars], found: SetId[] = [];
  if (cs.some((c) => /[A-Za-z]/.test(c))) found.push('english');
  if (cs.filter((c) => EUROPEAN.has(c)).length >= 8) found.push('european');
  if (cs.some((c) => HEBREW.includes(c))) found.push('hebrew');
  return alphabets(found);
}
/** What an alphabet contains, in one line. */
export const detailOf = (id: SetId) => (id === 'english' ? 'A–Z, a–z, numbers and punctuation' : id === 'hebrew' ? 'Alef to Tav, final forms, numbers and punctuation' : `Adds é, ñ, ü, ß and ${Math.floor((ACCENTED.length + SPECIAL.length) / 10) * 10 - 10} more letters to English`);

export const isHebrew = (c: string) => /[\u0590-\u05ff]/.test(c);
export const isMark = (c: string) => ACCENTS.includes(c);

/** What a font needs before it feels complete to someone typing with it. */
const EVERYDAY = [...DIGITS, ...'.,:;!?\'"-()'];
const ESSENTIAL: Record<SetId, string[]> = { english: [...LATIN_UPPER, ...LATIN_LOWER, ...EVERYDAY], hebrew: [...HEBREW, ...EVERYDAY], european: [...ACCENTS, ...SPECIAL] };
export const essentials = (sets: readonly SetId[]) => [...new Set(sets.flatMap((s) => ESSENTIAL[s]))];

export type Zone = { top: 'asc' | 'cap' | 'xh' | 'heb' | null; bottom: 'base' | 'desc' | null; round?: 'both' | 'top' | 'bottom' };
/** Which guide lines a character should touch, and where curves may overshoot them. */
export function zoneOf(c: string): Zone | null {
  const d = c.normalize('NFD')[0];
  if (c !== d) return null;
  if ('CGOQS0368&'.includes(c)) return { top: 'cap', bottom: 'Q'.includes(c) ? null : 'base', round: 'both' };
  if ('JU'.includes(c)) return { top: 'cap', bottom: 'base', round: 'bottom' };
  if ('5'.includes(c)) return { top: 'cap', bottom: 'base', round: 'bottom' };
  if ('29?'.includes(c)) return { top: 'cap', bottom: 'base', round: c === '9' ? 'both' : 'top' };
  if (/[A-Z147!]/.test(c)) return { top: 'cap', bottom: 'base' };
  if ('aceos'.includes(c)) return { top: 'xh', bottom: 'base', round: 'both' };
  if ('mnr'.includes(c)) return { top: 'xh', bottom: 'base', round: 'top' };
  if ('u'.includes(c)) return { top: 'xh', bottom: 'base', round: 'bottom' };
  if ('vwxz'.includes(c)) return { top: 'xh', bottom: 'base' };
  if ('bdhkl'.includes(c)) return { top: 'asc', bottom: 'base', round: 'bd'.includes(c) ? 'bottom' : undefined };
  if (c === 'f') return { top: 'asc', bottom: 'base', round: 'top' };
  if ('ti'.includes(c)) return { top: null, bottom: 'base' };
  if ('gpqy'.includes(c)) return { top: 'xh', bottom: 'desc', round: c === 'y' ? undefined : 'both' };
  if (c === 'j') return { top: null, bottom: 'desc' };
  if ('יל'.includes(c)) return { top: c === 'ל' ? null : 'heb', bottom: c === 'ל' ? 'base' : null };
  if (HEB_FINAL.includes(c) && c !== 'ם' || c === 'ק') return { top: 'heb', bottom: 'desc' };
  if (HEBREW.includes(c)) return { top: 'heb', bottom: 'base' };
  return null;
}

/** "Start from a similar letter" suggestions. flip: h = mirror, v = upside down, r = turn 180°. */
export const SIMILAR: Record<string, [string, ('h' | 'v' | 'r')?][]> = {
  b: [['d', 'h'], ['p', 'v'], ['q', 'r']], d: [['b', 'h'], ['q', 'v'], ['p', 'r']], p: [['b', 'v'], ['q', 'h'], ['d', 'r']],
  q: [['p', 'h'], ['d', 'v'], ['b', 'r']], n: [['u', 'r'], ['h'], ['m']], u: [['n', 'r']], h: [['n']], m: [['n']], c: [['e'], ['o']],
  e: [['c'], ['o']], o: [['c'], ['e']], E: [['F'], ['L']], F: [['E'], ['P']], P: [['R'], ['F']], R: [['P'], ['B']], B: [['P'], ['8']],
  C: [['G'], ['O']], G: [['C'], ['O']], O: [['Q'], ['C'], ['0']], Q: [['O']], D: [['O']], V: [['A', 'v'], ['v']], A: [['V', 'v']], W: [['M', 'v'], ['V']],
  M: [['W', 'v'], ['N']], N: [['M']], Z: [['z'], ['N']], S: [['s'], ['5']], s: [['S']], v: [['V'], ['y']], w: [['W'], ['v']], x: [['X']], z: [['Z']],
  X: [['x']], Y: [['V']], k: [['K']], K: [['k']], l: [['I']], I: [['l']], i: [['j'], ['ı']], j: [['i']], T: [['I']], L: [['E']], H: [['I']], U: [['O'], ['u']],
  y: [['v']], g: [['q']], '6': [['9', 'r']], '9': [['6', 'r']], '0': [['O']], '3': [['8'], ['B']], '8': [['3'], ['B']], '1': [['I']], '5': [['S']], '2': [['Z']], '7': [['T']],
  '(': [[')', 'h']], ')': [['(', 'h']], '[': [[']', 'h']], ']': [['[', 'h']], '{': [['}', 'h']], '}': [['{', 'h']], '<': [['>', 'h']], '>': [['<', 'h']],
  '«': [['»', 'h'], ['‹']], '»': [['«', 'h'], ['›']], '‹': [['›', 'h']], '›': [['‹', 'h']], '/': [['\\', 'h']], '\\': [['/', 'h']],
  '¡': [['!', 'r']], '¿': [['?', 'r']], '’': [['‘', 'r'], [',']], '‘': [['’', 'r']], '“': [['”', 'r']], '”': [['“', 'r']], ':': [['.']], ';': [[':']], '…': [['.']],
  '–': [['-']], '—': [['–']], '=': [['-']], ˋ: [['´', 'h']], '´': [['ˋ', 'h']], ˇ: [['ˆ', 'v']], ˆ: [['ˇ', 'v']],
  ר: [['ד'], ['ך']], ד: [['ר']], ה: [['ח'], ['ר']], ח: [['ה'], ['ת']], ת: [['ח']], ך: [['ר'], ['כ']], כ: [['ב']], ב: [['כ']], ן: [['ו']], ו: [['ן'], ['י']], י: [['ו']],
  ז: [['ו']], ם: [['ס'], ['מ']], ס: [['ם']], מ: [['ם']], נ: [['ג']], ג: [['נ']], ף: [['פ']], פ: [['כ'], ['ף']], ץ: [['צ']], צ: [['ץ']], ק: [['ה']], ש: [['ע']], ע: [['ש']],
};

const NAMES: Record<string, string> = {
  ' ': 'space', '.': 'period', ',': 'comma', ':': 'colon', ';': 'semicolon', '!': 'exclam', '?': 'question', "'": 'quotesingle', '"': 'quotedbl', '-': 'hyphen', _: 'underscore',
  '(': 'parenleft', ')': 'parenright', '[': 'bracketleft', ']': 'bracketright', '{': 'braceleft', '}': 'braceright', '/': 'slash', '\\': 'backslash', '|': 'bar', '@': 'at',
  '#': 'numbersign', $: 'dollar', '%': 'percent', '&': 'ampersand', '*': 'asterisk', '+': 'plus', '=': 'equal', '<': 'less', '>': 'greater', '^': 'asciicircum', '~': 'asciitilde', '`': 'grave',
  '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine',
};
/** A production glyph name that every font tool accepts. */
export const glyphName = (c: string) => {
  const n = c.codePointAt(0)!;
  return NAMES[c] ?? (/^[A-Za-z]$/.test(c) ? c : n > 0xffff ? 'u' + n.toString(16).toUpperCase() : 'uni' + n.toString(16).toUpperCase().padStart(4, '0'));
};
/** Everyday names, for labels and search. */
const TITLES: Record<string, string> = {
  ' ': 'Space', '.': 'Full stop', ',': 'Comma', ':': 'Colon', ';': 'Semicolon', '!': 'Exclamation mark', '?': 'Question mark', "'": 'Straight quote', '"': 'Straight double quote', '-': 'Hyphen', _: 'Underscore',
  '(': 'Opening bracket', ')': 'Closing bracket', '[': 'Opening square bracket', ']': 'Closing square bracket', '{': 'Opening curly bracket', '}': 'Closing curly bracket', '/': 'Slash', '\\': 'Backslash', '|': 'Vertical bar', '@': 'At sign',
  '#': 'Hash', $: 'Dollar', '%': 'Percent', '&': 'And sign (ampersand)', '*': 'Star (asterisk)', '+': 'Plus', '=': 'Equals', '<': 'Less than', '>': 'Greater than', '^': 'Caret', '~': 'Wave (tilde)', '`': 'Backtick',
  '‘': 'Opening quote', '’': 'Closing quote (apostrophe)', '“': 'Opening double quote', '”': 'Closing double quote', '–': 'Short dash', '—': 'Long dash', '…': 'Three dots', '•': 'Bullet', '«': 'Opening double angle quote', '»': 'Closing double angle quote', '‹': 'Opening angle quote', '›': 'Closing angle quote',
  '¡': 'Upside-down exclamation mark', '¿': 'Upside-down question mark', '€': 'Euro', '£': 'Pound', '¥': 'Yen', '©': 'Copyright', '®': 'Registered', '°': 'Degree', '×': 'Times', '÷': 'Divide', '·': 'Middle dot', '₪': 'Shekel',
  '´': 'Acute accent', ˋ: 'Grave accent', ˆ: 'Circumflex', '˜': 'Tilde accent', '¨': 'Two dots (umlaut)', '˚': 'Ring', ˇ: 'Caron', '¯': 'Macron', '˘': 'Breve', '˙': 'Dot above', '˝': 'Double acute', '¸': 'Cedilla', '˛': 'Ogonek',
  ß: 'Sharp s', æ: 'Small ae', œ: 'Small oe', Æ: 'Capital AE', Œ: 'Capital OE', ø: 'Small o with slash', Ø: 'Capital O with slash', ð: 'Small eth', Ð: 'Capital eth', þ: 'Small thorn', Þ: 'Capital thorn', ł: 'Small l with stroke', Ł: 'Capital L with stroke', đ: 'Small d with stroke', Đ: 'Capital D with stroke', ı: 'Small i without dot',
  '־': 'Hebrew hyphen (maqaf)', '׳': 'Hebrew single quote (geresh)', '״': 'Hebrew double quote (gershayim)',
};
'Alef Bet Gimel Dalet He Vav Zayin Het Tet Yod Kaf Final-kaf Lamed Mem Final-mem Nun Final-nun Samekh Ayin Pe Final-pe Tsadi Final-tsadi Qof Resh Shin Tav'.split(' ').forEach((n, i) => { TITLES[HEBREW[i]] = `Hebrew ${n.replace('Final-', 'final ')}`; });
export function describe(c: string): string {
  if (TITLES[c]) return TITLES[c];
  if (/^\d$/.test(c)) return `Number ${c}`;
  const k = decompose(c), base = k ? k[0].char : c;
  if (/^[A-Za-z]$/.test(base)) return `${base < 'a' ? 'Capital' : 'Small'} ${base}${k ? ` with ${c.normalize('NFD').includes('\u0326') ? 'comma below' : TITLES[k[1].char].toLowerCase()}` : ''}`;
  return `Character ${c}`;
}
