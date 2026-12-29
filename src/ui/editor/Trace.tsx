import { useEffect, useRef, useState } from 'react';
import { describe } from '../../core/charsets';
import { toSvgPath } from '../../core/geometry/outline-path';
import type { Contour } from '../../core/model/types';
import type { RGBA } from '../../core/trace/image';
import { oops, setGlyph, useApp } from '../../store/app';
import { engine, imageWorker } from '../../store/engine';
import { Button, FileButton, Sheet, Slider, Switch } from '../common';
import { dataUrl, pixels, readImage } from '../image';
import { clear, edit } from './state';

interface Result { contours: Contour[]; place: { x: number; y: number; k: number }; im: RGBA; d: string }
type Crop = { x: number; y: number; w: number; h: number };
/** Picture of one letter → outline, on this device. */
export function Trace({ char, onClose }: { char: string; onClose: () => void }) {
  const [pic, setPic] = useState<{ c: HTMLCanvasElement; url: string } | null>(null), [crop, setCrop] = useState<Crop | null>(null), [level, setLevel] = useState(0), [smooth, setSmooth] = useState(35), [speck, setSpeck] = useState(20), [keep, setKeep] = useState(false), [r, setR] = useState<Result | null>(null), [busy, setBusy] = useState(false);
  const metrics = useApp((s) => s.project!.metrics), turn = useRef(0);
  const open = async ([f]: File[]) => { try { const c = await readImage(f, 2400); setR(null); setCrop(null); setPic({ c, url: c.toDataURL('image/jpeg', 0.8) }); } catch (e) { oops(e); } };
  useEffect(() => {
    if (!pic) return;
    const mine = ++turn.current;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const im = pixels(pic.c, crop ?? undefined, 1000), q = await imageWorker().call<{ contours: Contour[]; place: Result['place'] }>('trace', [im, char, metrics, { level: level / 100, smooth: smooth / 100, speck: speck / 100 }]);
        const clean = q.contours.length ? await engine.call<Contour[]>('expand', q.contours) : [];
        if (mine === turn.current) setR({ ...q, im, d: toSvgPath(clean) });
      } catch (e) { if (mine === turn.current) oops(e); }
      if (mine === turn.current) setBusy(false);
    }, 120);
    return () => clearTimeout(t);
  }, [pic, crop, level, smooth, speck, char, metrics]);
  const use = () => {
    if (!r) return;
    setGlyph(char, (g) => ({ ...g, contours: r.contours, components: undefined, from: undefined, spacing: undefined, image: keep ? { src: dataUrl(r.im), x: r.place.x, y: r.place.y, w: r.im.width * r.place.k, h: r.im.height * r.place.k, opacity: 0.35 } : g.image }));
    clear(); edit({ tool: 'select', auto: true }); onClose();
  };
  /** Picture only: the user draws over it by hand. */
  const under = () => { if (!r) return; setGlyph(char, (g) => ({ ...g, image: { src: dataUrl(r.im), x: r.place.x, y: r.place.y, w: r.im.width * r.place.k, h: r.im.height * r.place.k, opacity: 0.45 } })); clear(); edit({ tool: 'line', auto: true }); onClose(); };
  const top = metrics.asc + 60, h = top - metrics.desc + 60;
  return (
    <Sheet title={`Trace: ${describe(char)}`} onClose={onClose} wide footer={pic ? <><Button disabled={!r?.contours.length} onClick={under}>Draw over it</Button><Button kind="main" disabled={!r?.contours.length || busy} onClick={use}>Use this letter</Button></> : undefined}>
      {!pic ? <><p className="soft">Use a photo, scan or picture of one letter. Dark on a light background works best. The picture stays on this device.</p><div className="row"><FileButton kind="main" icon="photo" accept="image/*" onFiles={open}>Choose picture</FileButton><FileButton icon="photo" accept="image/*" capture="environment" onFiles={open}>Take photo</FileButton></div></> : (
        <div className="split even">
          <div className="stack"><CropBox url={pic.url} w={pic.c.width} h={pic.c.height} crop={crop} onCrop={setCrop} /><p className="hint">{crop ? 'Only the marked part is traced.' : 'Drag over the picture to mark just your letter.'}</p>
            <div className="row">{crop && <Button onClick={() => setCrop(null)}>Whole picture</Button>}<FileButton accept="image/*" onFiles={open}>Other picture</FileButton></div></div>
          <div className="stack">
            <div className={`traced ${busy ? 'wait' : ''}`}>{r?.contours.length ? <svg viewBox={`-120 ${-top} ${h * 1.1} ${h}`} role="img" aria-label="Traced letter"><path d={`M-120 0H2000M-120 ${-metrics.xh}H2000M-120 ${-metrics.cap}H2000`} className="guide" /><path d={r.d} /></svg> : <p className="soft">{busy ? 'Tracing…' : 'No letter found here. Try “Darker”, or mark another part.'}</p>}</div>
            <Slider label="Ink" value={level} min={-60} max={60} onChange={setLevel} reset={0} format={(v) => (v > 0 ? `+${v}` : String(v))} ends={['Thinner', 'Darker']} />
            <Slider label="Smoothness" value={smooth} min={0} max={100} onChange={setSmooth} reset={35} ends={['Every detail', 'Smooth']} />
            <Slider label="Ignore specks" value={speck} min={0} max={100} onChange={setSpeck} reset={20} />
            <Switch label="Keep the picture behind the letter" value={keep} onChange={setKeep} />
          </div>
        </div>)}
    </Sheet>
  );
}
function CropBox({ url, w, h, crop, onCrop }: { url: string; w: number; h: number; crop: Crop | null; onCrop: (c: Crop | null) => void }) {
  const box = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null), [live, setLive] = useState<Crop | null>(null);
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(w, ((e.clientX - r.left) / r.width) * w)), y: Math.max(0, Math.min(h, ((e.clientY - r.top) / r.height) * h)) }; };
  const rect = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }), show = live ?? crop;
  return <div ref={box} className="cropbox" style={{ aspectRatio: `${w}/${h}`, maxWidth: `calc(${innerWidth < 900 ? 28 : 46}dvh * ${w / h})` }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e); }} onPointerMove={(e) => { if (from.current) setLive(rect(from.current, at(e))); }} onPointerCancel={() => { from.current = null; setLive(null); }} onPointerUp={(e) => { if (from.current) { const r = rect(from.current, at(e)); if (r.w > w * 0.02 && r.h > h * 0.02) onCrop(r); } from.current = null; setLive(null); }}>
    <img src={url} alt="Your picture" draggable={false} />{show && <i style={{ left: `${(show.x / w) * 100}%`, top: `${(show.y / h) * 100}%`, width: `${(show.w / w) * 100}%`, height: `${(show.h / h) * 100}%` }} />}
  </div>;
}
