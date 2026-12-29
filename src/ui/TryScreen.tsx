import { useState } from 'react';
import type { SetId } from '../core/charsets';
import { isDrawn } from '../core/model/project';
import { change, go, setGlyph, useApp } from '../store/app';
import { useOutline } from '../store/engine';
import { BASE_SPACING } from '../core/model/metrics';
import type { Placed } from '../core/text';
import { Button, Slider } from './common';
import { TextView } from './TextView';

/** Name, text, and the alphabets it needs. */
const SAMPLES: [string, string, SetId[]][] = [
  ['Sentence', 'The quick brown fox jumps over the lazy dog.', ['english']], ['Capitals', 'SPHINX OF BLACK QUARTZ, JUDGE MY VOW', ['english']], ['Hebrew', 'דג סקרן שט בים מאוכזב ולפתע מצא חברה', ['hebrew']], ['Hebrew letters', 'אבגדהוזחטיכלמנסעפצקרשת\nךםןףץ', ['hebrew']], ['Mixed', 'Shalom שלום, 25 ארנבים!', ['english', 'hebrew']],
  ['Accents', 'Ça va? Größe, naïve café, jalapeño, Łódź, příliš', ['european']], ['Numbers', '0123456789  € 12.50  (30%)', []], ['Pairs', 'AVATAR Wave To Yes LT Pa. r, f. “V”', ['english']], ['Story', 'I wrote these letters myself.\nNow they are a font, and I can write anything I like with them, as often as I want.', ['english']], ['Hebrew story', 'את האותיות האלה כתבתי בעצמי.\nעכשיו הן גופן, ואפשר לכתוב איתן הכול, כמה שרוצים.', ['hebrew']],
];
export function TryScreen() {
  const p = useApp((s) => s.project!), samples = SAMPLES.filter(([, , need]) => need.every((x) => p.sets.includes(x))), [text, setText] = useState(samples[0][1]), [size, setSize] = useState(innerWidth < 600 ? 44 : 72), [sel, setSel] = useState<{ g: Placed; side: boolean } | null>(null);
  const has = Object.values(p.glyphs).some((g) => g.contours.length), lost = has ? [...new Set(text)].filter((c) => c.codePointAt(0)! > 32 && !isDrawn(p, c)) : [];
  return (
    <div className="split">
      <div className="stack">
        <TextView text={text || ' '} size={size} pick={(g, side) => setSel({ g, side })} picked={sel && { i: sel.g.i, side: sel.side }} />
        {!has && <p className="soft">Your font has no letters yet. Draw a few and they appear here.</p>}
        {!!lost.length && <p className="hint" role="status">Not in your font yet: {lost.slice(0, 30).join(' ')}{lost.length > 30 ? ' …' : ''}</p>}
        <label className="field"><span>Your text</span><textarea className="input" rows={3} dir="auto" value={text} onChange={(e) => { setText(e.target.value); setSel(null); }} /></label>
        <div className="chips" role="group" aria-label="Sample texts">{samples.map(([n, t]) => <button key={n} type="button" className={`chip ${t === text ? 'on' : ''}`} onClick={() => { setText(t); setSel(null); }}>{n}</button>)}</div>
      </div>
      <div className="stack">
        <section className="card"><Slider label="Size" value={size} min={14} max={180} onChange={setSize} format={(v) => `${v} px`} /></section>
        <section className="card" aria-live="polite">{!sel ? <><h2>Fine-tune the spacing</h2><p className="soft">Tap between two letters to move them closer or further apart. Tap a letter to change the space on its sides.</p></> : sel.side && sel.g.pair ? <Pair pair={sel.g.pair} auto={sel.g.kern} /> : <Sides char={sel.g.char} />}</section>
      </div>
    </div>
  );
}
function Pair({ pair, auto }: { pair: string; auto: number }) {
  const own = useApp((s) => s.project!.kerning[pair]);
  const set = (v: number | undefined, key: string | null = null) => change((p) => { const k = { ...p.kerning }; if (v === undefined) delete k[pair]; else k[pair] = v; return { ...p, kerning: k }; }, key);
  return <><h2>Space between {[...pair].join(' and ')}</h2><Slider label="Distance" value={own ?? auto} min={-200} max={200} step={2} onChange={(v) => set(v, `pair${pair}`)} format={(v) => (v > 0 ? `+${v}` : String(v))} onReset={own === undefined ? undefined : () => set(undefined)} ends={['Closer', 'Further']} hint={own === undefined ? 'Set automatically. Move the slider to choose your own.' : 'Your own setting for this pair.'} /></>;
}
export function Sides({ char, inEditor }: { char: string; inEditor?: boolean }) {
  const o = useOutline(char), g = useApp((s) => s.project!.glyphs[char]), shift = useApp((s) => s.project!.style.spacing) - BASE_SPACING;
  if (!g || !o || char === ' ') return <p className="soft">{char === ' ' ? 'The width of the space is set on the Style page.' : 'This character is still empty.'}</p>;
  const set = (l: number, r: number) => setGlyph(char, (x) => ({ ...x, spacing: { l: Math.round(l - shift), r: Math.round(r - shift) } }), `sides${char}`);
  return <><h2>Space around {char}</h2>
    <Slider label="Left side" value={Math.round(o.lsb)} min={-150} max={300} onChange={(v) => set(v, o.rsb)} />
    <Slider label="Right side" value={Math.round(o.rsb)} min={-150} max={300} onChange={(v) => set(o.lsb, v)} />
    <div className="row">{g.spacing && <Button onClick={() => setGlyph(char, ({ spacing: _, ...x }) => x)}>Automatic spacing</Button>}{!inEditor && <Button kind="quiet" onClick={() => go('edit', char)}>Edit this letter</Button>}</div></>;
}
