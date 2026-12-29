import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bend, ellipse, insertNode, keyOf, moveHandle, moveNodes, nearestSide, parseKey, rectangle, setNode, toCorner } from '../../core/edit';
import { isHebrew } from '../../core/charsets';
import { contoursBounds, dist, flatten, transform } from '../../core/geometry/curve';
import { fitFreehand, fitLoop } from '../../core/geometry/fit';
import { guideAt, guideDist, guidesOn, heightsOf, Hit, setGuide, snapPoint } from '../../core/guides';
import type { Component, Contour, Guide, Node, Pt } from '../../core/model/types';
import { cancelDrag, change, oops, setGlyph, useApp } from '../../store/app';
import { engine, useOutline } from '../../store/engine';
import { useSize } from '../common';
import { Frame, GRIP, gripPlaces, gripsOf, heightLines, Scene, selectionBox, toFont, toScreen } from './Scene';
import { clear, edit, EditState, selectNode, useEdit, View } from './state';

type Drag = { key: string; start: Pt; moved: boolean; tap?: () => void } & (
  | { kind: 'nodes'; keys: string[]; orig: Contour[] } | { kind: 'handle'; c: number; n: number; which: 'in' | 'out'; orig: Contour[] } | { kind: 'width' | 'round'; c: number; n: number; orig: Contour[] }
  | { kind: 'bend'; c: number; seg: number; t: number; orig: Contour[] } | { kind: 'shapes'; ids: number[]; orig: Contour[] } | { kind: 'scale'; hx: number; hy: number; ids: number[]; orig: Contour[] } | { kind: 'turn'; ids: number[]; orig: Contour[] }
  | { kind: 'curve'; c: number; n: number; orig: Contour[] } | { kind: 'mark'; orig: Component[] } | { kind: 'guide'; line: Guide; off: number } | { kind: 'brush'; pts: (Pt & { p: number })[] } | { kind: 'marquee' | 'figure' | 'knife' } | { kind: 'pan'; view: View });
type Draft = { kind: 'brush'; pts: Pt[] } | { kind: 'marquee' | 'figure' | 'knife'; a: Pt; b: Pt } | null;
let counter = 0;

export function Canvas({ char, ghost }: { char: string; ghost: { d: string; line: boolean; w: number } | null }) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), s = useEdit(), glyph = useApp((x) => x.project!.glyphs[char]), metrics = useApp((x) => x.project!.metrics), all = useApp((x) => x.project!.guides), out = useOutline(char);
  const [draft, setDraft] = useState<Draft>(null), [snapped, setSnapped] = useState<Hit | null>(null), [loupe, setLoupe] = useState<Pt | null>(null);
  const drag = useRef<Drag | null>(null), fingers = useRef(new Map<number, Pt>()), pinch = useRef<{ view: View; a: Pt; b: Pt } | null>(null), space = useRef(false), hebrew = isHebrew(char), [rest, setRest] = useState(0);
  const guides = useMemo(() => (s.own ? guidesOn({ guides: all }, char) : []), [all, char, s.own]);
  useSize(box, useCallback((w: number, h: number) => setSize({ w, h }), []));
  const f: Frame = useMemo(() => ({ v: s.view, w: size.w, h: size.h }), [s.view, size]), now = useRef({ f, s, glyph, guides, out });
  now.current = { f, s, glyph, guides, out };

  // Fit once per letter, screen size or press of the button. The view never moves by itself while someone is drawing.
  const adv = out?.advance ?? 600, ox = out?.contours.length ? out.originX : 0, fitted = useRef(''), known = !!out || (!glyph.contours.length && !glyph.components);
  if (!s.auto) fitted.current = '';
  useEffect(() => {
    const key = `${char} ${size.w} ${size.h} ${metrics.asc} ${metrics.desc}`;
    if (!s.auto || !size.w || !size.h || !known || fitted.current === key || drag.current?.kind === 'guide') return;
    fitted.current = key;
    const top = Math.max(metrics.asc, metrics.cap) + 70, low = metrics.desc - 50, k = Math.min(size.h / (top - low), size.w / Math.max(560, adv + 180));
    edit({ view: { x: ox + adv / 2, y: (top + low) / 2, k } });
  }, [s.auto, size, metrics, adv, ox, known, char, rest]);

  const put = (cs: Contour[], key: string) => setGlyph(char, (g) => ({ ...g, contours: cs }), key);
  const at = (e: { clientX: number; clientY: number }): Pt => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  /** Pulls a point onto guide lines and level with other points. */
  const snap = (p: Pt, skip: Set<string>, half: number, butt: boolean): Pt => {
    const { f, s, glyph, guides } = now.current;
    if (!s.snap) { setSnapped(null); return p; }
    const r = snapPoint(p, { near: 7 / f.v.k, half, butt, heights: heightsOf(metrics, hebrew), guides, points: glyph.contours.flatMap((c, i) => c.nodes.filter((_, j) => !skip.has(keyOf(i, j)))) });
    setSnapped(r.hit);
    return r.p;
  };
  /** The guide line under a finger. The baseline stays where it is. */
  const guideHit = (p: Pt, touch: boolean): Guide | null => {
    const { f, s, guides } = now.current, q = toFont(f, p), reach = touch ? 24 : 11, lines = [...guides, ...heightLines(metrics, hebrew)], grips = gripPlaces(f, lines);
    // A grip wins over a line that only passes by, and so does the line that is already selected.
    const spots = lines.map((g) => ({ g, d: Math.min(guideDist(g, q) * f.v.k, dist(p, grips.get(g.id)!) - 12) - (g.id === s.guide ? 5 : 0) })).filter((x) => x.d < reach);
    return spots.sort((a, b) => a.d - b.d)[0]?.g ?? null;
  };
  /** The grip, handle, point or side under a finger. Fingers get a wider reach than a mouse. */
  const hit = (p: Pt, touch: boolean) => {
    const { f, s, glyph } = now.current, reach = touch ? 24 : 11, cs = glyph.contours;
    if (s.sel.length === 1) {
      const [c, n] = parseKey(s.sel[0]), k = cs[c];
      if (k?.nodes[n]) {
        const g = gripsOf(f, k, n), q = k.nodes[n];
        const spots: { d: number; r: { kind: 'width' | 'round' | 'handle'; c: number; n: number; which?: 'in' | 'out' } }[] = [];
        if (g.bar) for (const b of [g.bar[0], g.bar[1]]) spots.push({ d: dist(p, b), r: { kind: 'width', c, n } });
        if (g.round) spots.push({ d: dist(p, g.round), r: { kind: 'round', c, n } });
        for (const w of ['in', 'out'] as const) if (q[w]) spots.push({ d: dist(p, toScreen(f, q[w]!)), r: { kind: 'handle', c, n, which: w } });
        const best = spots.sort((a, b) => a.d - b.d)[0];
        // The point itself wins when it is clearly closer.
        if (best && best.d < reach && best.d < dist(p, toScreen(f, q)) + 3) return best.r;
      }
    }
    let node: { c: number; n: number; d: number } | null = null;
    cs.forEach((k, c) => k.nodes.forEach((q, n) => { const d = dist(p, toScreen(f, q)) - (s.shapes.includes(c) ? 4 : 0); if (d < reach * 0.85 && (!node || d < node.d)) node = { c, n, d }; }));
    if (node) return { kind: 'node' as const, c: (node as { c: number }).c, n: (node as { n: number }).n };
    const side = nearestSide(cs, toFont(f, p));
    if (side && side.d * f.v.k < reach * 0.6) return { kind: 'side' as const, ...side };
    const q = toFont(f, p);
    for (let c = cs.length - 1; c >= 0; c--) {
      const k = cs[c];
      if (k.stroke ? (nearestSide([k], q)?.d ?? 1e9) < k.stroke.width / 2 : k.closed && inside(flatten(k, 20, 0.2), q)) return { kind: 'body' as const, c };
    }
    return null;
  };
  const boxHandle = (p: Pt, touch: boolean) => {
    const { f, s, glyph } = now.current;
    if (s.sel.length || !s.shapes.length) return null;
    const b = selectionBox(f, s.shapes.flatMap((i) => glyph.contours[i] ?? []));
    if (!b) return null;
    const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, r = touch ? 24 : 12;
    if (dist(p, { x: mx, y: b.y0 - 30 }) < r) return { kind: 'turn' as const };
    for (const [x, y, hx, hy] of [[b.x0, b.y0, -1, 1], [b.x1, b.y0, 1, 1], [b.x1, b.y1, 1, -1], [b.x0, b.y1, -1, -1], [mx, b.y0, 0, 1], [mx, b.y1, 0, -1], [b.x0, my, -1, 0], [b.x1, my, 1, 0]]) if (dist(p, { x, y }) < r * 0.8) return { kind: 'scale' as const, hx, hy };
    return null;
  };

  const down = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    const p = at(e), touch = e.pointerType !== 'mouse';
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, p);
    if (fingers.current.size === 2) {
      // A second finger means zooming; whatever the first one started is taken back.
      if (drag.current?.moved || drag.current?.kind === 'curve') cancelDrag(drag.current.key);
      drag.current = null; setDraft(null); setLoupe(null); setSnapped(null);
      const [a, b] = [...fingers.current.values()];
      pinch.current = { view: now.current.s.view, a, b };
      return;
    }
    if (fingers.current.size > 2 || pinch.current) return;
    const { f, s, glyph } = now.current, base = { key: `drag${++counter}`, start: p, moved: false }, orig = glyph.contours, q = toFont(f, p);
    if (s.tool === 'hand' || space.current || e.button === 1) { drag.current = { ...base, kind: 'pan', view: s.view }; return; }
    if (s.tool === 'guides') {
      const line = guideHit(p, touch);
      edit({ guide: line?.id ?? null });
      drag.current = line ? { ...base, kind: 'guide', line, off: line.at - guideAt(line, q) } : { ...base, kind: 'pan', view: s.view };
      return;
    }
    if (glyph.components) { drag.current = { ...base, kind: 'mark', orig: glyph.components }; return; }
    if (s.tool === 'brush') { drag.current = { ...base, kind: 'brush', pts: [{ ...q, p: e.pressure }] }; setDraft({ kind: 'brush', pts: [q] }); return; }
    if (s.tool === 'figure' || s.tool === 'knife') { drag.current = { ...base, kind: s.tool }; return; }
    const h = hit(p, touch);
    if (h && (h.kind === 'width' || h.kind === 'round')) { drag.current = { ...base, kind: h.kind, c: h.c, n: h.n, orig }; return; }
    if (h?.kind === 'handle') { drag.current = { ...base, kind: 'handle', c: h.c, n: h.n, which: h.which!, orig }; return; }
    if (s.tool === 'line' || s.tool === 'shape') { penDown(base, e.altKey, q, h?.kind === 'node' ? h : null, orig); return; }
    const b = boxHandle(p, touch);
    if (b) { drag.current = b.kind === 'turn' ? { ...base, kind: 'turn', ids: s.shapes, orig } : { ...base, kind: 'scale', hx: b.hx, hy: b.hy, ids: s.shapes, orig }; return; }
    if (h?.kind === 'node') {
      const key = keyOf(h.c, h.n), more = e.shiftKey, had = s.sel.includes(key);
      if (more) edit({ sel: had ? s.sel.filter((x) => x !== key) : [...s.sel, key], shapes: [...new Set([...s.shapes, h.c])] });
      else if (!had) selectNode(key);
      drag.current = { ...base, kind: 'nodes', keys: had || more ? [...new Set([...s.sel, key])] : [key], orig, tap: had && !more ? () => selectNode(key) : undefined };
      return;
    }
    if (h?.kind === 'side') {
      const on = s.shapes.includes(h.c);
      if (!on) edit({ shapes: e.shiftKey ? [...s.shapes, h.c] : [h.c], sel: [] });
      // Pulling a side of the selected shape bends it; a double tap adds a point there.
      drag.current = on ? { ...base, kind: 'bend', c: h.c, seg: h.seg, t: h.t, orig, tap: () => twice(p, () => addPoint(h.c, h.seg, h.t)) } : { ...base, kind: 'shapes', ids: [h.c], orig, tap: () => void twice(p, () => addPoint(h.c, h.seg, h.t)) };
      return;
    }
    if (h?.kind === 'body') {
      const ids = s.shapes.includes(h.c) ? s.shapes : e.shiftKey ? [...s.shapes, h.c] : [h.c];
      edit({ shapes: ids, sel: [] });
      drag.current = { ...base, kind: 'shapes', ids, orig };
      return;
    }
    drag.current = { ...base, kind: 'marquee', tap: clear };
  };
  const lastTap = useRef({ t: 0, p: { x: 0, y: 0 } });
  const twice = (p: Pt, run: () => void) => { const l = lastTap.current, t = performance.now(); if (t - l.t < 380 && dist(l.p, p) < 24) { run(); lastTap.current = { t: 0, p }; } else lastTap.current = { t, p }; };
  const addPoint = (c: number, seg: number, t: number) => { const cs = now.current.glyph.contours; put(cs.map((k, i) => (i === c ? insertNode(k, seg, t) : k)), `add${++counter}`); selectNode(keyOf(c, seg + 1)); };

  const penDown = (base: { key: string; start: Pt; moved: boolean }, alt: boolean, q: Pt, node: { c: number; n: number } | null, orig: Contour[]) => {
    const { s } = now.current, line = s.tool === 'line', act = s.active !== null && orig[s.active] && !orig[s.active].closed ? s.active : null, k = act !== null ? orig[act] : null;
    if (node) {
      const c = orig[node.c], last = c.nodes.length - 1, end = !c.closed && (node.n === 0 || node.n === last), mine = node.c === act;
      // As in other drawing programs, Alt pulls a new curve out of the last point and leaves the one before it alone.
      if (alt && mine && node.n === last) { drag.current = { ...base, kind: 'handle', c: node.c, n: last, which: 'out', orig }; return; }
      let tap = () => selectNode(keyOf(node.c, node.n));
      // First point again: close. Last point again: break the curve there, or done. End of another line: carry on from there.
      if (mine && node.n === 0 && c.nodes.length > 1) tap = () => { put(orig.map((x, i) => (i === act ? { ...x, closed: true } : x)), base.key); edit({ active: null, shapes: [node.c], sel: [] }); };
      else if (mine && node.n === last && c.nodes[last].out) tap = () => { put(toCorner(orig, node.c, last, true), base.key); selectNode(keyOf(node.c, last)); };
      else if (mine && node.n === last) tap = () => finishPen(char);
      else if (end && !!c.stroke === line && act === null) tap = () => { if (node.n === 0 && last) put(orig.map((x, i) => (i === node.c ? { ...x, nodes: [...x.nodes].reverse().map((n) => ({ ...n, in: n.out, out: n.in })) } : x)), base.key); selectNode(keyOf(node.c, last)); edit({ active: node.c }); };
      drag.current = { ...base, kind: 'nodes', keys: [keyOf(node.c, node.n)], orig, tap };
      return;
    }
    const spot = snap(q, new Set(), line ? s.width / 2 : 0, s.cap === 'butt'), n: Node = { x: Math.round(spot.x), y: Math.round(spot.y) };
    let c = act ?? orig.length, cs: Contour[];
    if (k && act !== null) { const prev = k.nodes[k.nodes.length - 1]; if (prev.w !== undefined) n.w = prev.w; cs = orig.map((x, i) => (i === act ? { ...x, nodes: [...x.nodes, n] } : x)); }
    else { c = orig.length; cs = [...orig, { nodes: [n], closed: false, ...(line ? { stroke: { width: s.width, cap: s.cap } } : {}) }]; }
    put(cs, base.key);
    const i = cs[c].nodes.length - 1;
    edit({ active: c, sel: [keyOf(c, i)], shapes: [c] });
    drag.current = { ...base, kind: 'curve', c, n: i, orig: cs };
  };

  const raf = useRef(0), pending = useRef<{ shiftKey: boolean; altKey: boolean; pointerType: string } | null>(null);
  const move = (e: React.PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const p = at(e);
    fingers.current.set(e.pointerId, p);
    const d = drag.current;
    if (d?.kind === 'brush') {
      // Every sample counts for a smooth line, also those between two frames.
      const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const x of all.length ? all : [e.nativeEvent]) d.pts.push({ ...toFont(now.current.f, at(x)), p: x.pressure });
    }
    pending.current = { shiftKey: e.shiftKey, altKey: e.altKey, pointerType: e.pointerType };
    if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; if (pending.current) step(fingers.current.get(e.pointerId) ?? p, pending.current); });
  };
  const step = (p: Pt, e: { shiftKey: boolean; altKey: boolean; pointerType: string }) => {
    if (pinch.current) {
      const [a, b] = [...fingers.current.values()], o = pinch.current;
      if (!a || !b) return;
      const k = Math.max(0.08, Math.min(6, (o.view.k * dist(a, b)) / Math.max(20, dist(o.a, o.b)))), m0 = toFont({ ...now.current.f, v: o.view }, { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 }), m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      edit({ auto: false, view: { k, x: m0.x - (m1.x - now.current.f.w / 2) / k, y: m0.y + (m1.y - now.current.f.h / 2) / k } });
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (!d.moved && dist(p, d.start) < (e.pointerType === 'mouse' ? 3 : 8)) return;
    d.moved = true;
    const { f } = now.current, q = toFont(f, p), a = toFont(f, d.start), v = { x: q.x - a.x, y: q.y - a.y };
    if (e.pointerType !== 'mouse' && ['nodes', 'handle', 'width', 'round', 'curve', 'bend'].includes(d.kind)) setLoupe(p);
    switch (d.kind) {
      case 'pan': edit({ auto: false, view: { ...d.view, x: d.view.x - v.x, y: d.view.y - v.y } }); break;
      case 'brush': setDraft({ kind: 'brush', pts: d.pts.slice() }); break;
      case 'marquee': case 'knife': setDraft({ kind: d.kind, a, b: q }); break;
      case 'figure': setDraft({ kind: 'figure', a, b: e.shiftKey ? square(a, q) : q }); break;
      case 'nodes': {
        const [c, n] = parseKey(d.keys[0]), k = d.orig[c], o = k.nodes[n], w = e.shiftKey ? (Math.abs(v.x) > Math.abs(v.y) ? { x: v.x, y: 0 } : { x: 0, y: v.y }) : v;
        const t = snap({ x: o.x + w.x, y: o.y + w.y }, new Set(d.keys), k.stroke ? (o.w ?? k.stroke.width) / 2 : 0, k.stroke?.cap === 'butt');
        put(moveNodes(d.orig, d.keys, { x: Math.round(t.x) - o.x, y: Math.round(t.y) - o.y }), d.key); break;
      }
      case 'guide': {
        const { out, s, guides } = now.current, level = d.line.kind === 'level', near = 6 / f.v.k, to = guideAt(d.line, q) + d.off;
        // Lines meet the edges of the ink and each other.
        const spots = !s.snap || e.altKey ? [] : [...(out?.contours ?? []).flatMap((k) => k.nodes.map((n) => guideAt(d.line, { x: n.x + out!.originX, y: n.y }))), ...(level ? heightsOf(metrics, hebrew).filter((h) => h.key !== d.line.id).map((h) => h.y) : []), ...guides.filter((g) => g.id !== d.line.id && g.kind === d.line.kind).map((g) => g.at)];
        const best = spots.reduce((m, x) => (Math.abs(x - to) < Math.abs(m - to) ? x : m), Infinity), at = Math.abs(best - to) < near ? best : to;
        change((p) => setGuide(p, d.line.id, { at }), d.key); break;
      }
      case 'handle': put(moveHandle(d.orig, d.c, d.n, d.which, { x: Math.round(q.x), y: Math.round(q.y) }, e.altKey), d.key); break;
      case 'width': case 'round': {
        const k = d.orig[d.c], g = gripsOf(f, k, d.n), c = toScreen(f, k.nodes[d.n]), r = { x: p.x - c.x, y: p.y - c.y };
        if (d.kind === 'width') { const px = Math.abs(r.x * g.dir!.x + r.y * g.dir!.y) - GRIP; put(setNode(d.orig, d.c, d.n, (x) => ({ ...x, w: Math.round(Math.max(6, Math.min(400, (px * 2) / f.v.k))) })), d.key); }
        else { const px = r.x * g.axis!.x + r.y * g.axis!.y - g.base!; put(setNode(d.orig, d.c, d.n, (x) => ({ ...x, r: Math.round(Math.max(0, Math.min(400, px / (0.6 * f.v.k)))) })), d.key); }
        break;
      }
      case 'bend': put(d.orig.map((k, i) => (i === d.c ? bend(k, d.seg, d.t, v) : k)), d.key); break;
      case 'shapes': put(d.orig.map((k, i) => (d.ids.includes(i) ? transform([k], 1, 0, 0, 1, Math.round(v.x), Math.round(v.y))[0] : k)), d.key); break;
      case 'curve': {
        // Alt breaks the curve while it is being pulled: what came before stays as it is.
        const out = { x: Math.round(q.x), y: Math.round(q.y) }, before = now.current.glyph.contours[d.c]?.nodes[d.n]?.in;
        put(setNode(d.orig, d.c, d.n, (n) => (e.altKey ? { ...n, out, ...(before ? { in: before } : {}) } : { ...n, smooth: true, out, ...(d.n ? { in: { x: 2 * n.x - out.x, y: 2 * n.y - out.y } } : {}) })), d.key); break;
      }
      case 'mark': put2(d.orig.map((k, i) => (i === 0 ? k : { ...k, dx: Math.round(k.dx + v.x), dy: Math.round(k.dy + v.y) })), d.key); break;
      case 'scale': case 'turn': {
        const b = contoursBounds(d.ids.map((i) => d.orig[i]));
        if (!b) break;
        let m: number[];
        if (d.kind === 'turn') {
          const c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
          let r = Math.atan2(q.y - c.y, q.x - c.x) - Math.PI / 2;
          const stepA = Math.PI / 12, near = Math.round(r / stepA) * stepA;
          if (e.shiftKey || Math.abs(near - r) < 0.035) r = near;
          const cos = Math.cos(r), sin = Math.sin(r);
          m = [cos, sin, -sin, cos, c.x - cos * c.x + sin * c.y, c.y - sin * c.x - cos * c.y];
        } else {
          const w = b.x1 - b.x0 || 1, h = b.y1 - b.y0 || 1, fx = d.hx < 0 ? b.x1 : b.x0, fy = d.hy < 0 ? b.y1 : b.y0;
          let sx = d.hx ? Math.max(0.05, (w + v.x * d.hx) / w) : 1, sy = d.hy ? Math.max(0.05, (h + v.y * d.hy) / h) : 1;
          // Corners keep proportions, sides stretch.
          if (d.hx && d.hy && !e.shiftKey) sx = sy = Math.max(sx, sy);
          m = [sx, 0, 0, sy, fx * (1 - sx), fy * (1 - sy)];
        }
        put(d.orig.map((k, i) => (d.ids.includes(i) ? transform([k], m[0], m[1], m[2], m[3], m[4], m[5])[0] : k)), d.key); break;
      }
    }
  };
  const put2 = (components: Component[], key: string) => setGlyph(char, (g) => ({ ...g, components }), key);
  const up = (e: React.PointerEvent) => {
    const p = fingers.current.get(e.pointerId);
    fingers.current.delete(e.pointerId);
    if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0; if (!pinch.current && p) step(p, e); }
    if (pinch.current) { if (!fingers.current.size) pinch.current = null; return; }
    const d = drag.current, w = draft;
    drag.current = null; setDraft(null); setLoupe(null); setSnapped(null);
    if (!d || !p || e.type === 'pointercancel') return;
    const { f, s, glyph } = now.current, a = toFont(f, d.start), q = toFont(f, p), key = `done${++counter}`;
    if (d.kind === 'guide') { setRest((n) => n + 1); return; }
    if (d.kind === 'brush') return finishBrush(d.pts, s, f, key);
    if (d.kind === 'figure') {
      const r = s.figure === 'dot' ? s.width * 0.62 : 120, b = d.moved ? (w?.kind === 'figure' ? w.b : q) : null, from = b ? a : { x: a.x - r, y: a.y - r }, to = b ?? { x: a.x + r, y: a.y + r };
      if (Math.abs(to.x - from.x) < 4 || Math.abs(to.y - from.y) < 4) return;
      put([...glyph.contours, s.figure === 'rectangle' ? rectangle(from, to) : ellipse(from, to)], key);
      edit({ tool: 'select', shapes: [glyph.contours.length], sel: [] });
      return;
    }
    if (d.kind === 'knife') { if (d.moved) engine.call<Contour[]>('cut', glyph.contours, a, q).then((cs) => { if (cs.length !== glyph.contours.length) { put(cs, key); clear(); } }, oops); return; }
    if (d.kind === 'marquee' && d.moved) {
      const [x0, x1] = [Math.min(a.x, q.x), Math.max(a.x, q.x)], [y0, y1] = [Math.min(a.y, q.y), Math.max(a.y, q.y)], sel = glyph.contours.flatMap((k, c) => k.nodes.flatMap((n, i) => (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1 ? [keyOf(c, i)] : [])));
      edit({ sel, shapes: [...new Set(sel.map((k) => parseKey(k)[0]))] });
      return;
    }
    if (!d.moved) d.tap?.();
  };
  const finishBrush = (raw: (Pt & { p: number })[], s: EditState, f: Frame, key: string) => {
    const cs = now.current.glyph.contours, total = raw.reduce((l, q, i) => l + (i ? dist(q, raw[i - 1]) : 0), 0);
    let c: Contour;
    // A tap leaves a dot.
    if (total < Math.max(12, 8 / f.v.k)) { const r = s.width / 2, q = raw[0]; c = ellipse({ x: q.x - r, y: q.y - r }, { x: q.x + r, y: q.y + r }); }
    else {
      const loop = total > 260 && dist(raw[0], raw[raw.length - 1]) < Math.max(34, s.width * 0.6), tol = 3 + s.steady * 0.16;
      c = { ...(loop ? fitLoop(raw, tol) : fitFreehand(raw, tol)), stroke: { width: s.width, cap: s.cap } };
      if (s.pressure) { const lo = Math.min(...raw.map((x) => x.p)), hi = Math.max(...raw.map((x) => x.p)); if (hi - lo > 0.05) c = { ...c, nodes: c.nodes.map((n) => { let b = raw[0]; for (const r of raw) if (dist(r, n) < dist(b, n)) b = r; return { ...n, w: Math.round(s.width * (0.35 + 1.3 * b.p)) }; }) }; }
    }
    put([...cs, settle(c)], key);
  };
  /** Brings the ends of a brush stroke onto a guide line when they nearly touch it. */
  const settle = (c: Contour): Contour => {
    const b = contoursBounds([c]);
    if (!b || !now.current.s.snap) return c;
    const ys = [...heightsOf(metrics, hebrew).map((l) => l.y), ...now.current.guides.filter((g) => g.kind === 'level').map((g) => g.at)], pull = (y: number) => { const t = ys.reduce((m, l) => (Math.abs(l - y) < Math.abs(m - y) ? l : m), 1e9); return Math.abs(t - y) < 26 ? t : y; };
    const y0 = pull(b.y0), y1 = pull(b.y1), h = b.y1 - b.y0, w = c.stroke?.width ?? 0;
    if (h - w < 40) { const dy = y0 !== b.y0 ? y0 - b.y0 : y1 - b.y1; return transform([c], 1, 0, 0, 1, 0, dy)[0]; }
    const k = (y1 - y0 - w) / (h - w);
    return transform([c], 1, 0, 0, k, 0, y0 + w / 2 - (b.y0 + w / 2) * k)[0];
  };

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { f, s } = now.current, p = at(e);
      if (e.ctrlKey || e.metaKey || (e.deltaMode === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 100 && !e.shiftKey)) { const m = toFont(f, p), k = Math.max(0.08, Math.min(6, s.view.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0016)))); edit({ auto: false, view: { k, x: m.x - (p.x - f.w / 2) / k, y: m.y + (p.y - f.h / 2) / k } }); }
      else edit({ auto: false, view: { ...s.view, x: s.view.x + (e.shiftKey ? e.deltaY : e.deltaX) / s.view.k, y: s.view.y - (e.shiftKey ? 0 : e.deltaY) / s.view.k } });
    };
    const key = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement).matches?.('input, textarea, button')) { space.current = e.type === 'keydown'; if (space.current) e.preventDefault(); } };
    el.addEventListener('wheel', wheel, { passive: false }); addEventListener('keydown', key); addEventListener('keyup', key);
    return () => { el.removeEventListener('wheel', wheel); removeEventListener('keydown', key); removeEventListener('keyup', key); };
  }, []);

  const b = s.tool === 'select' && !s.solid && !s.sel.length && s.shapes.length && !glyph.components ? selectionBox(f, s.shapes.flatMap((i) => glyph.contours[i] ?? [])) : null;
  const props = { glyph, out, metrics, hebrew, guides, ghost, s, snapped };
  return (
    <div ref={box} className={`canvas tool-${s.tool}`} data-testid="canvas" role="application" aria-label={`Drawing area for ${char}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
      <svg width={size.w} height={size.h}>
        <Scene {...props} f={f}>
          {b && <g className="box"><rect x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} /><line x1={(b.x0 + b.x1) / 2} x2={(b.x0 + b.x1) / 2} y1={b.y0} y2={b.y0 - 30} /><circle cx={(b.x0 + b.x1) / 2} cy={b.y0 - 30} r={7} />{[[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [(b.x0 + b.x1) / 2, b.y0], [(b.x0 + b.x1) / 2, b.y1], [b.x0, (b.y0 + b.y1) / 2], [b.x1, (b.y0 + b.y1) / 2]].map(([x, y], i) => <rect key={i} className="grab" x={x - 5} y={y - 5} width={10} height={10} rx={2} />)}</g>}
          <DraftView draft={draft} f={f} s={s} />
        </Scene>
      </svg>
      {loupe && <svg className={`loupe ${loupe.x < size.w / 2 ? 'right' : ''}`} width={132} height={132}><Scene {...props} labels={false} f={{ w: 132, h: 132, v: { ...toFont(f, loupe), k: f.v.k * 2 } }} /><path d="M66 58v16M58 66h16" className="cross" /></svg>}
    </div>
  );
}
function DraftView({ draft, f, s }: { draft: Draft; f: Frame; s: EditState }) {
  if (!draft) return null;
  if (draft.kind === 'brush') { const d = draft.pts.map((q, i) => { const p = toScreen(f, q); return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join(''); return <path d={draft.pts.length > 1 ? d : `${d}h.01`} className="wet" strokeWidth={s.width * f.v.k} strokeLinecap={s.cap === 'round' ? 'round' : s.cap === 'flat' ? 'square' : 'butt'} />; }
  const a = toScreen(f, draft.a), b = toScreen(f, draft.b), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
  if (draft.kind === 'knife') return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="cut" />;
  if (draft.kind === 'marquee') return <rect x={x} y={y} width={w} height={h} className="marquee" />;
  return s.figure === 'rectangle' ? <rect x={x} y={y} width={w} height={h} className="wetfill" /> : <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} className="wetfill" />;
}
/** Ends the line or shape being drawn. A filled shape closes; a lone point goes away. */
export function finishPen(char: string) {
  const { active } = useEdit.getState(), cs = useApp.getState().project?.glyphs[char]?.contours;
  edit({ active: null });
  const k = active !== null ? cs?.[active] : undefined;
  if (!k || !cs || k.closed) return;
  const enough = k.nodes.length > (k.stroke || k.nodes.some((n) => n.in || n.out) ? 1 : 2);
  if (!enough) { setGlyph(char, (g) => ({ ...g, contours: cs.filter((_, i) => i !== active) }), `finish${++counter}`); clear(); }
  else { if (!k.stroke) setGlyph(char, (g) => ({ ...g, contours: cs.map((x, i) => (i === active ? { ...x, closed: true } : x)) }), `finish${++counter}`); edit({ sel: [], shapes: [active!] }); }
}
const square = (a: Pt, b: Pt): Pt => { const d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)); return { x: a.x + Math.sign(b.x - a.x || 1) * d, y: a.y + Math.sign(b.y - a.y || 1) * d }; };
function inside(poly: Pt[], p: Pt) { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r; } return r; }
