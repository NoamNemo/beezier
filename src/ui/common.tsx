import { ButtonHTMLAttributes, CSSProperties, ReactNode, useEffect, useId, useRef, useState } from 'react';
import { dismiss, useApp } from '../store/app';
import { useOutline } from '../store/engine';
import { Icon, IconName } from './icons';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'plain' | 'quiet' | 'danger'; icon?: IconName };
export const Button = ({ kind = 'plain', icon, children, className = '', ...p }: BtnProps) => <button type="button" className={`btn ${kind} ${className}`} {...p}>{icon && <Icon name={icon} size={20} />}{children}</button>;
export const IconButton = ({ icon, label, on, className = '', ...p }: BtnProps & { icon: IconName; label: string; on?: boolean }) => <button type="button" className={`iconbtn ${on ? 'on' : ''} ${className}`} aria-label={label} title={label} aria-pressed={on} {...p}><Icon name={icon} /></button>;

interface SliderProps { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; reset?: number | null; onReset?: () => void; hint?: string; disabled?: boolean; ends?: [string, string]; compact?: boolean }
export function Slider({ label, value, min, max, step = 1, onChange, format = String, reset, onReset, hint, disabled, ends, compact }: SliderProps) {
  const id = useId(), pct = ((value - min) / (max - min)) * 100, changed = onReset ? true : reset !== undefined && reset !== null && value !== reset;
  return (
    <div className={`slider ${compact ? 'compact' : ''}`}>
      <div className="slider-top"><label htmlFor={id}>{label}</label>
        {changed && (reset !== undefined || onReset) && <button type="button" className="reset" onClick={() => (onReset ? onReset() : onChange(reset!))}>Reset</button>}
        <output htmlFor={id}>{format(value)}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(+e.target.value)} style={{ '--at': `${Math.max(0, Math.min(100, pct))}%` } as CSSProperties} aria-valuetext={format(value)} />
      {ends && <div className="slider-ends"><span>{ends[0]}</span><span>{ends[1]}</span></div>}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}
/** An exact number with buttons for small steps. */
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  // While someone types, the box keeps what they typed, also when it is not a number yet.
  const id = useId(), [text, setText] = useState<string | null>(null), ok = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v))));
  return <div className="stepper"><label htmlFor={id}>{label}</label>
    <button type="button" aria-label={`${label}: less`} disabled={value <= min} onClick={() => ok(value - 1)}><i aria-hidden="true">−</i></button>
    <input id={id} type="number" min={min} max={max} step={1} value={text ?? value} onChange={(e) => { setText(e.target.value); const v = e.target.valueAsNumber; if (v >= min && v <= max) ok(v); }} onBlur={(e) => { const v = e.target.valueAsNumber; if (text !== null && Number.isFinite(v)) ok(v); setText(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    <button type="button" aria-label={`${label}: more`} disabled={value >= max} onClick={() => ok(value + 1)}><i aria-hidden="true">+</i></button></div>;
}
export function Segmented<T extends string>({ label, value, options, onChange, tall }: { label: string; value: T | null; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void; tall?: boolean }) {
  return <div className={`seg ${tall ? 'tall' : ''}`} role="radiogroup" aria-label={label}>{options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.icon && <Icon name={o.icon} size={tall ? 22 : 18} />}{o.label}</button>)}</div>;
}
export function Switch({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="switch"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} /><i aria-hidden="true" /></label>;
}
/** Bottom sheet on phones, centred window on larger screens. */
export function Sheet({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={`sheet ${wide ? 'wide' : ''}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-in"><header><h2 id={id}>{title}</h2><IconButton icon="close" label="Close" onClick={onClose} /></header><div className="sheet-body">{children}</div>{footer && <footer>{footer}</footer>}</div>
    </dialog>
  );
}
export interface Action { label: string; icon?: IconName; run: () => void; danger?: boolean; hint?: string }
export const ActionList = ({ items, onDone }: { items: Action[]; onDone?: () => void }) => <div className="actions">{items.map((a) => <button key={a.label} type="button" className={a.danger ? 'danger' : ''} onClick={() => { onDone?.(); a.run(); }}>{a.icon && <Icon name={a.icon} />}<span>{a.label}{a.hint && <small>{a.hint}</small>}</span></button>)}</div>;

export function Toasts() {
  const list = useApp((s) => s.toasts);
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.tone ?? ''}`}><span>{t.text}</span>{t.action && <button type="button" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}<button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}><Icon name="close" size={16} /></button></div>)}</div>;
}
/** One finished letter, sitting on its baseline inside a fixed frame. */
export function GlyphView({ char, pad = 0.06 }: { char: string; pad?: number }) {
  const o = useOutline(char), m = useApp((s) => s.project?.metrics);
  if (!m) return null;
  const top = Math.max(m.asc, m.cap) + 190, low = m.desc - 60, h = top - low, w = Math.max(h * 0.86, (o?.advance ?? 0) * (1 + pad)), x = ((o?.advance ?? 0) - w) / 2;
  if (!o?.contours.length) return <span className="ghostchar" aria-hidden="true" data-char={char} />;
  return <svg className="glyph" viewBox={`${x} ${-top} ${w} ${h}`} aria-hidden="true"><path d={o.d} /></svg>;
}
/** Asks for files. Resets itself, so the same file can be picked twice. */
export function FileButton({ accept, multiple, capture, onFiles, children, kind, icon, className }: { accept: string; multiple?: boolean; capture?: 'environment'; onFiles: (f: File[]) => void; children: ReactNode; kind?: BtnProps['kind']; icon?: IconName; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><Button kind={kind} icon={icon} className={className} onClick={() => ref.current!.click()}>{children}</Button><input ref={ref} type="file" hidden accept={accept} multiple={multiple} capture={capture} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} /></>;
}
/** Saves a file. Android adds an ending of its own ("My Font.otf.ttf") when it knows the type by another ending, so types are only named where they match. */
export function download(data: BlobPart, name: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function useSize(ref: React.RefObject<HTMLElement | null>, set: (w: number, h: number) => void) {
  const f = useRef(set); f.current = set;
  useEffect(() => { const el = ref.current!, o = new ResizeObserver(() => f.current(el.clientWidth, el.clientHeight)); o.observe(el); f.current(el.clientWidth, el.clientHeight); return () => o.disconnect(); }, [ref]);
}
