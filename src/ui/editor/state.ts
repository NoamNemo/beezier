import { create } from 'zustand';
import { parseKey } from '../../core/edit';
import type { Cap, Contour, Pt } from '../../core/model/types';

export type Tool = 'select' | 'brush' | 'line' | 'shape' | 'figure' | 'knife' | 'hand';
export type Figure = 'ellipse' | 'rectangle' | 'dot';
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
  view: View; auto: boolean;
}
const saved = (() => { try { return JSON.parse(localStorage.getItem('beezier.editor') ?? '{}'); } catch { return {}; } })();
export const useEdit = create<EditState>()(() => ({
  tool: 'select', figure: 'ellipse', sel: [], shapes: [], active: null, width: 80, cap: 'round', steady: 40, pressure: false, snap: true, ghost: 'line', solid: false, view: { x: 300, y: 260, k: 0.5 }, auto: true, ...saved,
}));
export const edit = useEdit.setState;
useEdit.subscribe((s, o) => { if (s.cap !== o.cap || s.steady !== o.steady || s.pressure !== o.pressure || s.snap !== o.snap || s.ghost !== o.ghost) try { localStorage.setItem('beezier.editor', JSON.stringify({ cap: s.cap, steady: s.steady, pressure: s.pressure, snap: s.snap, ghost: s.ghost })); } catch { /* private mode */ } });
export const clear = () => edit({ sel: [], shapes: [], active: null });
export const selectNode = (key: string) => edit({ sel: [key], shapes: [parseKey(key)[0]] });
let board: Contour[] | null = null;
export const clipboard = { get: () => board, set: (c: Contour[]) => { board = structuredClone(c); } };
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
