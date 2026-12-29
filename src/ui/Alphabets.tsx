import { useState } from 'react';
import { ALPHABETS, alphabet, alphabets, charsOf, detailOf, SetId, switchSet } from '../core/charsets';
import { addStarter, isDrawn, withSets } from '../core/model/project';
import type { Cap, Project } from '../core/model/types';
import { change, loadStarter, oops, toast, undo, useApp } from '../store/app';
import looks from '../assets/starters.json';
import { Button, Sheet, Switch } from './common';
import { Icon } from './icons';

export const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
export const titles = (sets: readonly SetId[]) => listed(sets.map((s) => alphabet(s).title));

/** Large on/off buttons for choosing the alphabets of a new font. */
export function AlphabetPicker({ value, onChange }: { value: SetId[]; onChange: (v: SetId[]) => void }) {
  return (
    <div className="field"><span id="which">Alphabets in your font</span>
      <div className="alphabets" role="group" aria-labelledby="which">{ALPHABETS.map((a) => {
        const on = value.includes(a.id);
        return <button key={a.id} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => onChange(switchSet(value, a.id, !on))}><span className="mark" aria-hidden="true">{a.mark}</span><span className="grow"><b>{a.title}</b><small>{detailOf(a.id)}</small></span><span className="tick" aria-hidden="true">{on && <Icon name="check" size={16} />}</span></button>;
      })}</div>
      <p className={value.length ? 'hint' : 'warn'} role="status">{value.length ? 'You can add or remove alphabets at any time.' : 'Pick at least one alphabet to start.'}</p>
    </div>
  );
}
/** The ready-made alphabet that most of the font's letters come from. */
function mainStarter(p: Project) {
  const count = new Map<string, number>(), drawn = Object.values(p.glyphs).filter((g) => g.contours.length);
  for (const g of drawn) if (g.from && looks.some((l) => l.id === g.from)) count.set(g.from, (count.get(g.from) ?? 0) + 1);
  const [id, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
  return id ? { id, look: looks.find((l) => l.id === id)!.look, most: n! > drawn.length / 2, cap: drawn.find((g) => g.from === id && g.contours[0].stroke)?.contours[0].stroke?.cap ?? ('round' as Cap) } : null;
}
/** Adds alphabets to an open font, or takes them out. */
export function AlphabetSheet({ onClose, add }: { onClose: () => void; add?: SetId[] }) {
  const p = useApp((s) => s.project!), [sets, setSets] = useState(() => alphabets([...p.sets, ...(add ?? [])])), [from] = useState(() => mainStarter(p)), [ready, setReady] = useState(!!from?.most), [busy, setBusy] = useState(false);
  const fresh = sets.filter((s) => !p.sets.includes(s)), gone = p.sets.filter((s) => !sets.includes(s)), stay = new Set(charsOf(sets)), leaving = sets.length ? charsOf(gone).filter((c) => !stay.has(c) && isDrawn(p, c)).length : 0, back = charsOf(fresh).filter((c) => p.parked[c]?.contours.length).length;
  const save = async () => {
    setBusy(true);
    try {
      const f = ready && from && fresh.length ? await loadStarter(from.id) : null;
      change((q) => { const n = withSets(q, sets); return f ? addStarter(n, f, charsOf(fresh).filter((c) => !q.glyphs[c] && !n.glyphs[c].contours.length), from!.cap) : n; });
      toast(`Your font now has ${titles(sets)}.`, { action: { label: 'Undo', run: undo } });
      onClose();
    } catch (e) { oops(e); setBusy(false); }
  };
  return (
    <Sheet title="Alphabets in this font" onClose={onClose} footer={<Button kind="main" disabled={busy || !sets.length || (!fresh.length && !gone.length)} onClick={() => void save()}>Save</Button>}>
      <div className="options">{ALPHABETS.map((a) => <Switch key={a.id} label={a.title} hint={detailOf(a.id)} value={sets.includes(a.id)} onChange={(on) => setSets(switchSet(sets, a.id, on))} />)}</div>
      {!!fresh.length && from && <Switch label="Start with ready-made letters" hint={`The new letters come from “${from.look}”, like others in this font`} value={ready} onChange={setReady} />}
      <div role="status" className="stack" style={{ gap: 8 }}>
        {!sets.length && <p className="warn">A font needs at least one alphabet.</p>}
        {!!leaving && <p className="hint">{leaving} drawn {leaving === 1 ? 'character leaves' : 'characters leave'} the font. The drawings are kept, and come back when you switch {titles(gone)} on again.</p>}
        {!!back && <p className="hint">Your {back} earlier {back === 1 ? 'drawing comes' : 'drawings come'} back.</p>}
      </div>
    </Sheet>
  );
}
