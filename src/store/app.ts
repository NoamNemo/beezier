import { create } from 'zustand';
import { isDrawn, upgrade } from '../core/model/project';
import type { StarterFile } from '../core/model/starters';
import type { Glyph, Project, Style } from '../core/model/types';
import type { TextResult } from '../workers/engine';
import { loadProject, saveProject } from './db';
import { engine } from './engine';

export type Screen = 'home' | 'letters' | 'edit' | 'style' | 'try' | 'paper' | 'finish';
export interface Toast { id: number; text: string; action?: { label: string; run: () => void }; tone?: 'bad' }
interface State {
  project: Project | null; past: Project[]; future: Project[];
  screen: Screen; char: string; saved: boolean; toasts: Toast[]; loading: boolean;
}
export const useApp = create<State>()(() => ({ project: null, past: [], future: [], screen: 'home', char: 'A', saved: true, toasts: [], loading: true }));
const { getState: get, setState: set } = useApp;

/* ---------- moving around: every screen has an address, so the phone's back button works ---------- */
export function go(screen: Screen, char?: string, replace = false) {
  const id = get().project?.id, hash = screen === 'home' || !id ? '#/' : `#/${id}/${screen}${screen === 'edit' ? `/${encodeURIComponent(char ?? get().char)}` : ''}`;
  if (location.hash === hash) return;
  if (replace) { history.replaceState(null, '', hash); void route(); } else location.hash = hash;
}
export async function route() {
  const [, id, screen, char] = location.hash.split('/');
  if (!id) { await flush(); set({ screen: 'home', project: null, past: [], future: [], loading: false }); return; }
  if (get().project?.id !== id) {
    const p = await loadProject(id).catch(() => undefined);
    if (!p) { set({ loading: false }); history.replaceState(null, '', '#/'); set({ screen: 'home' }); return; }
    openProject(p, false);
  }
  const c = char ? decodeURIComponent(char) : get().char;
  set({ screen: (['letters', 'edit', 'style', 'try', 'paper', 'finish'].includes(screen) ? screen : 'letters') as Screen, char: get().project!.glyphs[c] ? c : get().project!.order[0], loading: false });
  if (screen !== 'edit') window.scrollTo(0, 0);
}
export function openProject(p: Project, navigate = true, to: Screen = 'letters', char?: string) {
  set({ project: upgrade(p), past: [], future: [], saved: !navigate });
  engine.sync(get().project);
  if (navigate) { schedule(); go(to, char); }
}

/* ---------- changes, undo, autosave ---------- */
let lastKey: string | null = null, lastAt = 0;
/** Applies a change. Changes with the same `key` in quick succession (sliders, drags) count as one undo step. */
export function change(f: (p: Project) => Project, key: string | null = null) {
  const s = get(), p = s.project;
  if (!p) return;
  const n = f(p);
  if (n === p) return;
  const merge = key !== null && key === lastKey && (key.startsWith('drag') || Date.now() - lastAt < 1200) && s.past.length > 0;
  lastKey = key; lastAt = Date.now();
  const next = { ...n, updated: Date.now() };
  set({ project: next, past: merge ? s.past : [...s.past.slice(-99), p], future: [], saved: false });
  engine.sync(next); schedule();
}
/** Takes back a drag that turned out to be a pinch. */
export function cancelDrag(key: string) {
  const s = get(), n = s.past[s.past.length - 1];
  if (key !== lastKey || !n) return;
  lastKey = null;
  set({ project: n, past: s.past.slice(0, -1) });
  engine.sync(n);
}
export function undo() { step('past', 'future'); }
export function redo() { step('future', 'past'); }
function step(from: 'past' | 'future', to: 'past' | 'future') {
  const s = get(), p = s.project, n = s[from][s[from].length - 1];
  if (!p || !n) return;
  lastKey = null;
  const changed = Object.keys(n.glyphs).filter((c) => n.glyphs[c] !== p.glyphs[c]);
  // The letter on screen can be gone after undoing "add a character" or a change of alphabets.
  const gone = s.screen === 'edit' && !n.glyphs[s.char];
  set({ project: n, [from]: s[from].slice(0, -1), [to]: [...s[to], p], saved: false, ...(gone ? { screen: 'letters', char: n.order[0] } : {}) } as Partial<State>);
  engine.sync(n); schedule();
  if (gone) { go('letters', undefined, true); return; }
  // Take the user to the letter that just changed, so undo is never a mystery.
  if (s.screen === 'edit' && changed.length === 1 && changed[0] !== s.char) go('edit', changed[0], true);
}
export const setGlyph = (c: string, f: (g: Glyph) => Glyph, key: string | null = null) => change((p) => { const g = p.glyphs[c], n = g && f(g); return !n || n === g ? p : { ...p, glyphs: { ...p.glyphs, [c]: n } }; }, key);
export const setStyle = (s: Partial<Style>, key: string | null = null) => change((p) => ({ ...p, style: { ...p.style, ...s } }), key);

let timer = 0, saving: Promise<void> | null = null;
function schedule() { clearTimeout(timer); timer = window.setTimeout(() => void flush(), 700); }
export async function flush() {
  clearTimeout(timer);
  if (saving) await saving;
  const p = get().project;
  if (!p || get().saved) return;
  saving = (async () => {
    try {
      const has = (c: string) => isDrawn(p, c), sampleText = [...(has('ש') && !has('n') ? 'שלום' : 'Hamburg')].filter(has).join('') || p.order.filter(has).slice(0, 6).join('');
      const t = sampleText ? await engine.call<TextResult>('text', sampleText, 1e6).catch(() => null) : null, line = t?.lines[0];
      const sample = t && line ? { d: line.glyphs.map((g) => move(t.paths[g.char], g.x)).join(''), w: line.width, h: t.asc - t.desc, base: t.asc } : undefined;
      await saveProject(p, { id: p.id, family: p.meta.family, updated: p.updated, letters: p.order.filter(has).length, sample });
      if (get().project === p) set({ saved: true }); else schedule();
    } catch { toast('This device could not save your work. Download a backup from the Finish page.', { tone: 'bad' }); }
  })();
  await saving; saving = null;
}
/** Shifts an absolute path sideways. */
export const move = (d: string, dx: number) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${Math.round((+x + dx) * 10) / 10} ${y}`);

/* ---------- messages ---------- */
let toastId = 0;
export function toast(text: string, o: Omit<Toast, 'id' | 'text'> = {}) {
  const id = ++toastId;
  set({ toasts: [...get().toasts.slice(-1), { id, text, ...o }] });
  setTimeout(() => dismiss(id), o.action ? 7000 : 4500);
}
export const dismiss = (id: number) => set({ toasts: get().toasts.filter((t) => t.id !== id) });
export const oops = (e: unknown) => toast(e instanceof Error && e.message ? e.message : 'Something went wrong.', { tone: 'bad' });

const files = new Map<string, Promise<StarterFile>>();
export function loadStarter(id: string): Promise<StarterFile> {
  let f = files.get(id);
  if (!f) {
    f = fetch(`${import.meta.env.BASE_URL}starters/${id}.json`).then((r) => { if (!r.ok) throw new Error('The ready-made letters could not be loaded. Check your connection and try again.'); return r.json(); });
    f.catch(() => files.delete(id));
    files.set(id, f);
  }
  return f;
}
