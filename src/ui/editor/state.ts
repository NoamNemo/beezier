import { create } from 'zustand';
import { parseKey } from '../../core/edit';
import type { Cap, Contour, Pt } from '../../core/model/types';

export type Tool = 'select' | 'brush' | 'line' | 'shape' | 'figure' | 'knife' | 'hand' | 'guides';
export type Figure = 'ellipse' | 'rectangle' | 'dot';
/** Size of the text preview in the corner. */
export type PreviewSize = 'off' | 'small' | 'medium' | 'large';
export interface View { x: number; y: number; k: number }
export interface EditState {
  tool: Tool; figure: Figure;
  /** Selected points, "contour:point". */
  sel: string[];
  /** Selected shapes. */
  shapes: number[];
  /** The line or shape that the next tap continues. */
  active: number | null;
  width: number; cap: Cap; steady: number; pressure: boolean;
  snap: boolean; ghost: string | null; solid: boolean;
  /** Selected guide line: one of the user's own, or a height of the font. */
  guide: string | null;
  /** Whether the user's own guide lines show. */
  own: boolean; preview: PreviewSize;
  view: View; auto: boolean;
}
const KEEP = ['cap', 'steady', 'pressure', 'snap', 'ghost', 'own', 'preview'] as const;
const saved = (() => { try { return JSON.parse(localStorage.getItem('beezier.editor') ?? '{}'); } catch { return {}; } })();
export const useEdit = create<EditState>()(() => ({
  tool: 'select', figure: 'ellipse', sel: [], shapes: [], active: null, width: 80, cap: 'round', steady: 40, pressure: false, snap: true, ghost: 'line', solid: false, guide: null, own: true, preview: 'small', view: { x: 300, y: 260, k: 0.5 }, auto: true, ...saved,
}));
export const edit = useEdit.setState;
useEdit.subscribe((s, o) => { if (KEEP.some((k) => s[k] !== o[k])) try { localStorage.setItem('beezier.editor', JSON.stringify(Object.fromEntries(KEEP.map((k) => [k, s[k]])))); } catch { /* private mode */ } });
export const clear = () => edit({ sel: [], shapes: [], active: null });
export const selectNode = (key: string) => edit({ sel: [key], shapes: [parseKey(key)[0]] });
let board: Contour[] | null = null;
export const clipboard = { get: () => board, set: (c: Contour[]) => { board = structuredClone(c); } };
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
