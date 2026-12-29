import { isHebrew } from '../charsets';
import type { Outline, Project } from '../model/types';
import { Edge, edgeOf, gapBetween, kernPair } from './spacing';

export interface Kerner { get(first: string, second: string): number; classOf(char: string): string }
type Kind = 'upper' | 'lower' | 'heb' | 'digit' | 'mark';
const kindOf = (c: string): Kind => (isHebrew(c) && /\p{L}/u.test(c) ? 'heb' : /\p{Lu}/u.test(c) ? 'upper' : /\p{L}/u.test(c) ? 'lower' : /\d/.test(c) ? 'digit' : 'mark');
/** Straight and round letters whose neighbours need no kerning; they set the rhythm of the whole font. */
const RHYTHM: Record<Kind, [string, string]> = { upper: ['H', 'O'], lower: ['n', 'o'], heb: ['ח', 'ס'], digit: ['H', 'O'], mark: ['n', 'o'] };

/** Accented letters kern like their base letter, unless the accent sticks out sideways. */
export function makeKerner(p: Project, outline: (c: string) => Outline | undefined): Kerner {
  const edges = new Map<string, Edge | null>(), memo = new Map<string, number>(), info = new Map<Kind, { target: number; normal: number }>();
  const edge = (c: string) => {
    if (!edges.has(c)) { const o = outline(c); edges.set(c, o?.contours.length ? edgeOf(c, o) : null); }
    return edges.get(c)!;
  };
  const classOf = (c: string) => {
    const g = p.glyphs[c], o = g?.components && outline(c);
    if (!g?.components?.length || !o || !o.bounds || g.spacing) return c;
    const base = outline(g.components[0].char);
    return base && Math.abs(base.advance - o.advance) < 1 && o.bounds.x0 > 5 && o.bounds.x1 < o.advance - 5 ? g.components[0].char : c;
  };
  const rhythm = (k: Kind) => {
    let r = info.get(k);
    if (!r) {
      const [s, o] = RHYTHM[k].map((c) => ({ o: outline(c), e: edge(c) })), t = s.e ? (k === 'heb' ? s.o!.rsb : s.o!.lsb) : p.style.spacing;
      const own = [s, o].flatMap((x) => (x.e ? [gapBetween(x.e, x.e, t).mean] : []));
      info.set(k, (r = { target: t, normal: own.length ? Math.max(Math.min(...own) + 25, Math.max(...own) + 4) : t * 2 + 55 }));
    }
    return r;
  };
  const auto = (a: string, b: string) => {
    const l = edge(a), r = edge(b), ka = kindOf(a), kb = kindOf(b);
    if (!l || !r || (ka === 'mark' && kb === 'mark') || (ka === 'digit' && kb === 'digit')) return 0;
    if (ka === 'mark' || kb === 'mark') {
      // Punctuation: only what differs from standing next to a straight letter counts.
      const first = ka === 'mark', other = first ? kb : ka, t = rhythm(other).target, ref = edge(RHYTHM[other][0]), at = first ? 'a' : 'b';
      return ref ? Math.min(0, kernPair(gapBetween(l, r, t, at), t, (first ? gapBetween(l, ref, t, at) : gapBetween(ref, r, t, at)).mean + 25, 0.8)) : 0;
    }
    const x = rhythm(ka), y = rhythm(kb), t = (x.target + y.target) / 2;
    return kernPair(gapBetween(l, r, t), t, (x.normal + y.normal) / 2, ka === 'lower' && kb === 'lower' ? 0.5 : 0.85);
  };
  return {
    classOf,
    get(a, b) {
      a = classOf(a); b = classOf(b);
      const k = a + b, manual = p.kerning[k];
      if (manual !== undefined) return manual;
      if (!p.style.autoKern) return 0;
      let v = memo.get(k);
      if (v === undefined) memo.set(k, (v = isHebrew(a) || isHebrew(b) ? auto(b, a) : auto(a, b)));
      return v;
    },
  };
}
