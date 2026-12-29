/** Line layout for previews, with left-to-right and Hebrew mixed. */
type Dir = 'L' | 'R' | 'N' | null;
const dirOf = (c: string): Dir => (/[\u0590-\u05ff\ufb1d-\ufb4f]/.test(c) ? 'R' : /\p{L}/u.test(c) ? 'L' : /\d/.test(c) ? 'N' : null);
const MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«', '‹': '›', '›': '‹' };
export const isRtl = (text: string) => { for (const c of text) { const d = dirOf(c); if (d === 'R') return true; if (d === 'L') return false; } return false; };

/** Characters in the order they appear on the page, left to right. `i` is the position in the text. */
export function visualOrder(text: string, rtl = isRtl(text)): { char: string; i: number; rtl: boolean }[] {
  const cs = [...text], dir = cs.map(dirOf), lv: boolean[] = [];
  let strong = rtl;
  for (let i = 0; i < cs.length; i++) {
    if (dir[i] === 'R' || dir[i] === 'L') { strong = dir[i] === 'R'; lv[i] = strong; continue; }
    if (dir[i] === 'N') { lv[i] = false; continue; }
    // Spaces and punctuation follow their neighbours when both agree, otherwise the line's own direction.
    let j = i;
    while (j < cs.length && dir[j] === null) j++;
    const next = j < cs.length ? (dir[j] === 'N' ? strong : dir[j] === 'R') : rtl;
    for (; i < j; i++) lv[i] = strong === next ? strong : rtl;
    i--;
  }
  const at = cs.map((char, i) => ({ char: lv[i] ? MIRROR[char] ?? char : char, i, rtl: lv[i] || (rtl && dir[i] === 'N') })), runs: (typeof at)[] = [];
  at.forEach((x, i) => (i && lv[i] === lv[i - 1] ? runs[runs.length - 1].push(x) : runs.push([x])));
  const flat = runs.map((r) => (lv[r[0].i] ? r.reverse() : r));
  if (rtl) return flat.reverse().flat();
  // Numbers inside a Hebrew phrase on a left-to-right line: flip the whole phrase.
  const out: typeof runs = [];
  for (let i = 0; i < flat.length; i++) {
    let j = i;
    while (lv[flat[j][0].i] && j + 2 < flat.length && flat[j + 1].every((x) => dir[x.i] === 'N') && lv[flat[j + 2][0].i]) j += 2;
    out.push(...flat.slice(i, j + 1).reverse()); i = j;
  }
  return out.flat();
}
/** What the small preview shows: the first of the user's own lines that has this letter, otherwise the letter among its neighbours. */
export function previewText(char: string, own: string | undefined, drawn: (c: string) => boolean): string {
  const line = own?.split('\n').map((l) => l.trim()).find((l) => [...l].includes(char));
  if (line) return line;
  const [a, b] = dirOf(char) === 'R' ? ['ח', 'ס'] : /\p{Lu}|\d/u.test(char) ? ['H', 'O'] : ['n', 'o'], x = drawn(a) ? a : '', y = drawn(b) ? b : '';
  return `${x}${char}${x}${y}${char}${y}`;
}
export interface Placed { char: string; i: number; x: number; adv: number; /** Kerning before this letter. */ kern: number; /** Logical pair the kerning belongs to. */ pair: string | null }
export interface Line { glyphs: Placed[]; width: number; rtl: boolean }
/** Breaks text into lines no wider than `max` (font units). `kern` takes a logical pair. */
export function layout(text: string, max: number, advance: (c: string) => number, kern: (a: string, b: string) => number): Line[] {
  const lines: Line[] = [];
  let offset = 0;
  for (const para of text.split('\n')) {
    const rtl = isRtl(para), words = para.split(/(?<= )/), rows: { t: string; at: number }[] = [];
    let cur = '', start = 0, pos = 0;
    const width = (t: string) => { const c = [...t.trimEnd()]; return c.reduce((w, x, i) => w + advance(x) + (i ? kern(c[i - 1], x) : 0), 0); };
    for (const w of words) {
      if (cur && width(cur + w) > max) { rows.push({ t: cur, at: start }); start = pos; cur = ''; }
      cur += w; pos += [...w].length;
    }
    rows.push({ t: cur, at: start });
    for (const r of rows) {
      const order = visualOrder(r.t, rtl), glyphs: Placed[] = [];
      let x = 0;
      order.forEach((g, k) => {
        const p = order[k - 1], pair = p && Math.abs(p.i - g.i) === 1 && g.char !== ' ' && p.char !== ' ' ? (g.i > p.i ? p.char + g.char : g.char + p.char) : null;
        const kn = pair ? kern([...pair][0], [...pair][1]) : 0, adv = advance(g.char);
        x += kn; glyphs.push({ char: g.char, i: g.i + r.at + offset, x, adv, kern: kn, pair }); x += adv;
      });
      lines.push({ glyphs, width: x, rtl });
    }
    offset += [...para].length + 1;
  }
  return lines;
}
