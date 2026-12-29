import { useState } from 'react';
import { DEFAULT_STYLE } from '../core/model/project';
import type { Contour } from '../core/model/types';
import { change, oops, setStyle, toast, useApp } from '../store/app';
import { engine } from '../store/engine';
import { Button, Segmented, Slider, Switch } from './common';
import { TextView } from './TextView';

const PRESETS = [{ value: '-40', label: 'Light' }, { value: '0', label: 'As drawn' }, { value: '30', label: 'Medium' }, { value: '60', label: 'Bold' }] as const;
const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
export function StyleScreen() {
  const s = useApp((x) => x.project!.style), hebrew = useApp((x) => !!x.project!.glyphs['ש']?.contours.length), latin = useApp((x) => !!x.project!.glyphs.n?.contours.length || !!x.project!.glyphs.H?.contours.length), overrides = useApp((x) => Object.values(x.project!.glyphs).filter((g) => g.weight || g.round !== undefined).length);
  const [busy, setBusy] = useState(false), small = innerWidth < 600, sample = [latin || !hebrew ? (small ? 'Hamburg' : 'Hamburg & Jazz') : '', hebrew ? (small ? 'דג שט בים' : 'דג סקרן שט בים') : ''].filter(Boolean).join('\n');
  const bake = async () => {
    setBusy(true);
    try {
      const done = await engine.call<Record<string, Contour[]>>('bake');
      change((p) => ({ ...p, style: { ...p.style, weight: 0, round: 0 }, glyphs: Object.fromEntries(Object.entries(p.glyphs).map(([c, g]) => [c, done[c] ? { ...g, contours: done[c], weight: undefined, round: undefined } : g])) }));
      toast('Weight and roundness are now part of the drawings.');
    } catch (e) { oops(e); }
    setBusy(false);
  };
  return (
    <div className="split">
      <div className="sticky"><TextView text={sample} size={small ? 64 : 84} /></div>
      <div className="stack">
        <section className="card">
          <h2>Weight</h2>
          <Segmented label="Weight presets" value={PRESETS.find((x) => +x.value === s.weight)?.value ?? null} onChange={(v) => setStyle({ weight: +v })} options={[...PRESETS]} />
          <Slider label="Thickness" value={s.weight} min={-70} max={120} onChange={(weight) => setStyle({ weight }, 'weight')} format={signed} reset={0} ends={['Thin', 'Heavy']} />
          <Switch label="Keep letters the same height" hint="Strokes grow inwards at the top and bottom" value={s.keepHeight} onChange={(keepHeight) => setStyle({ keepHeight })} />
        </section>
        <section className="card">
          <h2>Corners</h2>
          <Slider label="Roundness" value={s.round} min={0} max={80} onChange={(round) => setStyle({ round }, 'round')} reset={0} ends={['Sharp', 'Soft']} />
          <Switch label="Outer corners" value={s.roundOuter} onChange={(roundOuter) => setStyle({ roundOuter })} />
          <Switch label="Inner corners" value={s.roundInner} onChange={(roundInner) => setStyle({ roundInner })} />
        </section>
        <section className="card">
          <h2>Spacing</h2>
          <Slider label="Between letters" value={s.spacing} min={20} max={160} onChange={(spacing) => setStyle({ spacing }, 'spacing')} reset={DEFAULT_STYLE.spacing} ends={['Tight', 'Airy']} />
          <Slider label="Between words" value={s.space} min={120} max={500} onChange={(space) => setStyle({ space }, 'space')} reset={DEFAULT_STYLE.space} />
          <Switch label="Even out pairs" hint="Closes gaps such as A V and T o (kerning)" value={s.autoKern} onChange={(autoKern) => setStyle({ autoKern })} />
        </section>
        <section className="card">
          <p className="soft">These settings stay adjustable. Your drawings do not change until you apply them.{overrides ? ` ${overrides} letters have their own setting on top.` : ''}</p>
          <Button disabled={busy || (!s.weight && !s.round && !overrides)} onClick={() => void bake()}>{busy ? 'Applying…' : 'Apply to the drawings'}</Button>
        </section>
      </div>
    </div>
  );
}
