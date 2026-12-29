import { ACCENTS, alphabet, DIGITS, HEBREW, HEBREW_PUNCT, LATIN_LOWER, LATIN_UPPER, MORE_SYMBOLS, PUNCT, SetId, SPECIAL, SYMBOLS } from '../charsets';

/** Page geometry in millimetres, measured from the top-left of the marker frame. Shared by the PDF and the reader. */
export const PAPER = { a4: [210, 297], letter: [215.9, 279.4] } as const;
export type Paper = keyof typeof PAPER;
export const FRAME = { w: 180, h: 250 }, MARKER = 12, COLS = 6, ROWS = 6, PER_PAGE = COLS * ROWS;
const TOP = 16, CELL_W = FRAME.w / COLS, CELL_H = (FRAME.h - TOP * 2) / ROWS, LABEL = 5.2, PAD = 1.2;
/** Height that the writing box covers, in font units. */
export const BOX_TOP = 830, BOX_BOTTOM = -330;
export const BOX_H = CELL_H - LABEL - PAD, BOX_W = CELL_W - PAD * 2;
export const UNITS_PER_MM = (BOX_TOP - BOX_BOTTOM) / BOX_H;
export interface Rect { x: number; y: number; w: number; h: number }
export function cell(i: number): { label: Rect; box: Rect } {
  const x = (i % COLS) * CELL_W, y = TOP + Math.floor(i / COLS) * CELL_H;
  return { label: { x: x + PAD, y, w: BOX_W, h: LABEL }, box: { x: x + PAD, y: y + LABEL, w: BOX_W, h: BOX_H } };
}
/** Marker squares: top-left, top-right, bottom-right, bottom-left. */
export const MARKERS: Rect[] = [[0, 0], [FRAME.w - MARKER, 0], [FRAME.w - MARKER, FRAME.h - MARKER], [0, FRAME.h - MARKER]].map(([x, y]) => ({ x, y, w: MARKER, h: MARKER }));

const chunk = (a: string[]) => Array.from({ length: Math.ceil(a.length / PER_PAGE) }, (_, i) => a.slice(i * PER_PAGE, (i + 1) * PER_PAGE));
// Page numbers are printed into the markers: never renumber or reorder, or old printouts stop working. Only add at the end.
const FIXED: string[][] = [
  ...chunk([...LATIN_UPPER, ...LATIN_LOWER, ...DIGITS, ...PUNCT, ...SYMBOLS]), // 0 to 2
  ...chunk([...'´ˋˆ˜¨˚ˇ¯˘˙˝¸˛ßæœÆŒøØðÐþÞłŁđĐ‘’“”–—…•«»‹›¡¿€£¥©®°×÷·']), // 3 and 4, no longer offered
  [...HEBREW, ...HEBREW_PUNCT], // 5
  [...ACCENTS, ...SPECIAL, ...MORE_SYMBOLS], // 6
  ...chunk([...DIGITS, ...PUNCT, ...SYMBOLS]), // 7 and 8
];
export const CUSTOM_BASE = 20, MAX_PAGES = 62, OLD_PAGES = [3, 4];
/** Printable pages of one alphabet. `shared`: numbers and punctuation, which the English pages also have. */
export interface TemplateSet { id: SetId; title: string; pages: number[]; shared: number[] }
export const SETS: TemplateSet[] = ([['english', [0, 1, 2], []], ['european', [6], []], ['hebrew', [5], [7, 8]]] as const).map(([id, pages, shared]) => ({ id, title: alphabet(id).title, pages: [...pages], shared: [...shared] }));
/** The pages to print for an alphabet, without asking for the same characters twice. */
export const pagesFor = (s: TemplateSet, sets: readonly SetId[]) => (s.id !== 'english' && sets.includes('english') ? s.pages : [...s.pages, ...s.shared]);
export const setOfPage = (page: number) => SETS.find((s) => s.pages.includes(page) || s.shared.includes(page));
export function pageChars(page: number, custom: string[][]): string[] | null {
  return page >= CUSTOM_BASE ? custom[page - CUSTOM_BASE] ?? null : FIXED[page] ?? null;
}
export const customPages = (chars: string[]) => chunk(chars);
