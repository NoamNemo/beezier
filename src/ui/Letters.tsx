import { memo, useMemo, useState } from 'react';
import { charsOf, describe, essentials, groupsOf, SetId, setsIn } from '../core/charsets';
import { addChars, addStarter, isDrawn } from '../core/model/project';
import { change, go, loadStarter, oops, toast, useApp } from '../store/app';
import { AlphabetSheet, titles } from './Alphabets';
import { Button, GlyphView, Sheet } from './common';
import { LookArt } from './Home';
import looks from '../assets/starters.json';

export function Letters() {
  const p = useApp((s) => s.project!), [only, setOnly] = useState<string>('all'), [adding, setAdding] = useState(false), [filling, setFilling] = useState(false), [sets, setSets] = useState<SetId[] | null>(null), [q, setQ] = useState('');
  const groups = useMemo(() => {
    const known = new Set(charsOf(p.sets)), own = p.order.filter((c) => !known.has(c));
    return [...groupsOf(p.sets), ...(own.length ? [{ id: 'own', title: 'Your own characters', chars: own, hint: undefined }] : [])];
  }, [p.order, p.sets]);
  const drawn = useMemo(() => new Set(p.order.filter((c) => isDrawn(p, c))), [p.order, p.glyphs]);
  const need = useMemo(() => essentials(p.sets), [p.sets]), done = need.filter((c) => drawn.has(c)).length;
  const find = q.trim(), shown = groups.filter((g) => only === 'all' || g.id === only || !groups.some((x) => x.id === only)).map((g) => ({ ...g, chars: find ? g.chars.filter((c) => find.includes(c) || describe(c).toLowerCase().includes(find.toLowerCase())) : g.chars })).filter((g) => g.chars.length);
  return (
    <>
      {done < need.length && <section className="card progress"><div className="row"><h2 className="grow">{done ? `${done} of ${need.length} everyday characters done` : 'Tap a letter to draw it'}</h2><Button icon="sparkle" onClick={() => setFilling(true)}>Fill the empty ones</Button></div><div className="meter" role="progressbar" aria-valuenow={done} aria-valuemax={need.length} aria-label="Everyday characters done"><i style={{ width: `${(done / need.length) * 100}%` }} /></div></section>}
      <div className="chips" role="group" aria-label="Show">{[{ id: 'all', title: 'All' }, ...groups].map((g) => <button key={g.id} type="button" className={`chip ${only === g.id ? 'on' : ''}`} aria-pressed={only === g.id} onClick={() => setOnly(g.id)}>{g.title}</button>)}</div>
      <div className="row find"><input className="input grow" type="search" placeholder="Find a character" aria-label="Find a character" value={q} onChange={(e) => setQ(e.target.value)} /><Button icon="plus" onClick={() => setAdding(true)}>Add</Button><Button icon="alphabets" onClick={() => setSets([])}>Alphabets</Button></div>
      {shown.map((g) => (
        <section key={g.id} className="group" aria-label={g.title}>
          <header><h2>{g.title}</h2><small>{g.chars.filter((c) => drawn.has(c)).length} of {g.chars.length}</small></header>
          {g.hint && <p className="hint">{g.hint}</p>}
          <div className="grid">{g.chars.map((c) => <Cell key={c} char={c} />)}</div>
        </section>
      ))}
      {!shown.length && <p className="soft">Nothing matches “{find}”. You can add it as a new character.</p>}
      {adding && <AddChars onClose={() => setAdding(false)} start={find} onWhole={(w) => { setAdding(false); setSets(w); }} />}
      {sets && <AlphabetSheet add={sets} onClose={() => setSets(null)} />}
      {filling && <FillEmpty chars={p.order.filter((c) => !drawn.has(c))} onClose={() => setFilling(false)} />}
    </>
  );
}
const Cell = memo(({ char }: { char: string }) => <button type="button" className="cell" aria-label={describe(char)} title={describe(char)} onClick={() => go('edit', char)}><i>{char}</i><GlyphView char={char} /></button>);

function AddChars({ onClose, start, onWhole }: { onClose: () => void; start: string; onWhole: (s: SetId[]) => void }) {
  const [v, set] = useState([...start].length <= 3 ? start : ''), glyphs = useApp((s) => s.project!.glyphs), mine = useApp((s) => s.project!.sets);
  const fresh = [...new Set(v.normalize('NFC'))].filter((c) => !glyphs[c] && c.codePointAt(0)! > 32 && !/[\u0300-\u036f\u0590-\u05c7\u200b-\u200f\ufe0f]/.test(c));
  const add = () => { if (!fresh.length) return; change((p) => addChars(p, fresh)); onClose(); go('edit', fresh[0]); };
  const whole = setsIn(fresh).filter((x) => !mine.includes(x));
  return <Sheet title="Add characters" onClose={onClose} footer={<Button kind="main" disabled={!fresh.length} onClick={add}>Add {fresh.length || ''}</Button>}><label className="field"><span>Type or paste them here</span><input className="input" value={v} autoFocus onChange={(e) => set(e.target.value)} placeholder="Ω ♥ ★ →" style={{ fontSize: '1.4rem' }} /></label><p className="hint">{v && !fresh.length ? 'Your font already has these.' : 'Greek, symbols, hearts, arrows: any single character works.'}</p>{!!whole.length && <div className="row"><Button onClick={() => onWhole(whole)}>Add all of {titles(whole)} instead</Button></div>}</Sheet>;
}
/** Fills blanks from a ready-made alphabet, scaled to this font. */
export function FillEmpty({ chars, onClose }: { chars: string[]; onClose: () => void }) {
  const [busy, setBusy] = useState(false), sets = useApp((s) => s.project!.sets);
  const pick = async (id: string) => { setBusy(true); try { const f = await loadStarter(id); change((p) => addStarter(p, f, chars)); toast('The empty characters are filled. Yours are untouched.'); onClose(); } catch (e) { oops(e); setBusy(false); } };
  return (
    <Sheet title="Fill the empty characters" onClose={onClose} wide>
      <p className="soft">Pick the alphabet that is closest to your own letters. Everything you have drawn stays as it is.</p>
      <div className="looks">{looks.map((l) => <button key={l.id} type="button" className="look" disabled={busy} onClick={() => void pick(l.id)}><LookArt l={l} sets={sets} /><b>{l.look}</b><small>From {l.name}</small></button>)}</div>
      <p className="hint">These letters come from open source fonts. While your font contains them, it stays under the SIL Open Font License: free to use, share and change.</p>
    </Sheet>
  );
}
