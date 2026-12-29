import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Project } from '../core/model/types';
import type { Out, Patch, TextResult } from '../workers/engine';
import { Remote } from '../workers/rpc';

type Listener = () => void;
const strip = (gs: Project['glyphs']) => Object.fromEntries(Object.entries(gs).map(([c, g]) => [c, g.image ? { ...g, image: undefined } : g]));

/** Keeps the worker's copy of the font up to date and hands out finished letters as they arrive. */
class Engine {
  readonly remote = new Remote(new Worker(new URL('../workers/engine.ts', import.meta.url), { type: 'module' }), (d) => this.receive(d));
  private outs = new Map<string, Out>();
  private subs = new Map<string, Set<Listener>>();
  private anyone = new Set<Listener>();
  private current: Project | null = null;
  private rev = 0;
  private wantTimer = 0;
  get version() { return this.rev; }
  sync(p: Project | null) {
    const old = this.current;
    if (p === old || !p) { this.current = p; return; }
    this.current = p; this.rev++;
    if (!old || old.id !== p.id) {
      this.outs.clear();
      this.post({ t: 'sync', rev: this.rev, full: true, patch: { ...p, glyphs: strip(p.glyphs), parked: {} }, want: this.want() });
    } else {
      const patch: Patch = {};
      for (const k of ['meta', 'metrics', 'style', 'sets', 'order', 'sources', 'kerning', 'customPages'] as const) if (p[k] !== old[k]) (patch as any)[k] = p[k];
      if (p.glyphs !== old.glyphs) {
        const diff = Object.entries(p.glyphs).filter(([c, g]) => g !== old.glyphs[c]), removed = Object.keys(old.glyphs).filter((c) => !p.glyphs[c]);
        if (diff.length) patch.glyphs = strip(Object.fromEntries(diff));
        if (removed.length) { patch.removed = removed; patch.glyphs ??= {}; }
      }
      this.post({ t: 'sync', rev: this.rev, full: false, patch });
    }
    this.anyone.forEach((f) => f());
  }
  private post(d: unknown) { this.remote.worker.postMessage(d); }
  private receive(d: any) {
    if (d.t !== 'outs') return;
    for (const [c, o] of Object.entries<Out>(d.items)) { this.outs.set(c, o); this.subs.get(c)?.forEach((f) => f()); }
  }
  private want() { return [...this.subs.keys()]; }
  get(c: string) { return this.outs.get(c); }
  subscribe(c: string, f: Listener) {
    let s = this.subs.get(c);
    if (!s) this.subs.set(c, (s = new Set()));
    s.add(f);
    clearTimeout(this.wantTimer);
    this.wantTimer = window.setTimeout(() => this.post({ t: 'want', want: this.want() }), 0);
    return () => { s.delete(f); if (!s.size && this.subs.get(c) === s) this.subs.delete(c); };
  }
  onChange(f: Listener) { this.anyone.add(f); return () => void this.anyone.delete(f); }
  call<T>(name: string, ...args: unknown[]) { return this.remote.call<T>(name, args); }
}
export const engine = new Engine();
export const useOutline = (c: string): Out | undefined => useSyncExternalStore((f) => engine.subscribe(c, f), () => engine.get(c));

/** Laid-out text that follows every change. Only the newest request counts, so sliders stay fluid. */
export function useText(text: string, max: number): TextResult | null {
  const [r, set] = useState<TextResult | null>(null), state = useRef({ busy: false, again: false, alive: true, text, max });
  state.current.text = text; state.current.max = max;
  const run = useRef(async () => {
    const s = state.current;
    if (s.busy) { s.again = true; return; }
    s.busy = true;
    try { do { s.again = false; const v = await engine.call<TextResult>('text', s.text, s.max); if (s.alive) set(v); } while (s.again && s.alive); } catch { /* the font was closed meanwhile */ }
    s.busy = false;
  });
  useEffect(() => { state.current.alive = true; const off = engine.onChange(() => void run.current()); return () => { off(); state.current.alive = false; }; }, []);
  useEffect(() => { void run.current(); }, [text, max]);
  return r;
}
let images: Remote | null = null, onProgress: ((f: number) => void) | null = null;
/** The image worker starts on first use. */
export function imageWorker(progress?: (f: number) => void): Remote {
  onProgress = progress ?? null;
  return (images ??= new Remote(new Worker(new URL('../workers/image.ts', import.meta.url), { type: 'module' }), (d) => { if (d.t === 'progress') onProgress?.(d.f); }));
}
