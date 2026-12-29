import { useEffect, useState } from 'react';
import logo from '../assets/logo.svg?raw';
import looks from '../assets/starters.json';
import { DEFAULT_SETS, SetId } from '../core/charsets';
import { duplicateProject, newProject, parseProject } from '../core/model/project';
import type { Project } from '../core/model/types';
import { loadStarter, oops, openProject, Screen, toast } from '../store/app';
import { Entry, listEntries, loadProject, removeProject, saveProject } from '../store/db';
import { engine } from '../store/engine';
import { AlphabetPicker, titles } from './Alphabets';
import { ActionList, download, FileButton, IconButton, Segmented, Sheet } from './common';
import { Icon } from './icons';

const ART = {
  paper: <><rect x="12" y="3" width="44" height="56" rx="4" fill="var(--paper)" stroke="var(--line)" strokeWidth="2" /><path d="M18 24h32M18 42h32" stroke="var(--rule)" strokeWidth="2" /><path d="M22 42l7-20 7 20M24 36h10M41 42V30M41 36c0-8 8-8 8 0v6" fill="none" stroke="var(--ink)" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" /></>,
  draw: <><path d="M10 48C16 10 40 60 58 14" fill="none" stroke="var(--ink)" strokeWidth="9" strokeLinecap="round" /><path d="M10 48C16 10 40 60 58 14" fill="none" stroke="var(--blue)" strokeWidth="1.500" /><path d="M2 46l16 4M51 10l14 8" stroke="var(--red)" strokeWidth="2.500" strokeLinecap="round" /><circle cx="10" cy="48" r="3.500" fill="var(--paper)" stroke="var(--red)" strokeWidth="2" /><circle cx="58" cy="14" r="3.500" fill="var(--paper)" stroke="var(--red)" strokeWidth="2" /></>,
  ready: <><path d="M4 50L16 14l12 36M8 38h16" fill="none" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /><path d="M36 50L48 14l12 36M40 38h16" fill="none" stroke="var(--ink)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" /></>,
  open: <><path d="M8 54V12h18l5 7h27v35z" fill="var(--wash)" stroke="var(--blue)" strokeWidth="2.500" strokeLinejoin="round" /><path d="M26 46l7-18 7 18M28.500 40h9" fill="none" stroke="var(--blue)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></>,
};
export function Home() {
  const [fonts, setFonts] = useState<Entry[] | null>(null), [ready, setReady] = useState(false), [menu, setMenu] = useState<Entry | null>(null), [sets, setSets] = useState<SetId[]>(DEFAULT_SETS), none = !sets.length;
  const refresh = () => listEntries().then(setFonts, () => setFonts([]));
  useEffect(() => { void refresh(); }, []);
  const name = () => { const n = new Set(fonts?.map((f) => f.family)); let i = 1; while (n.has(i === 1 ? 'My Font' : `My Font ${i}`)) i++; return i === 1 ? 'My Font' : `My Font ${i}`; };
  const begin = (p: Project, to: Screen, char?: string) => { void navigator.storage?.persist?.(); openProject(p, true, to, char); };
  const openFile = async ([f]: File[]) => {
    try {
      // Phones sometimes change the ending of a file name, so look inside: a backup is text that starts with a brace.
      const backup = /^\s*\{/.test(await f.slice(0, 64).text()) || /\.(json|beezier)$/i.test(f.name);
      begin(backup ? parseProject(await f.text()) : await engine.call<Project>('open', await f.arrayBuffer(), f.name), 'letters');
    } catch (e) { oops(e); }
  };
  const erase = async (e: Entry) => {
    const p = await loadProject(e.id);
    await removeProject(e.id); await refresh();
    toast(`“${e.family}” was deleted.`, p ? { action: { label: 'Undo', run: () => void saveProject(p, e).then(refresh) } } : {});
  };
  return (
    <main className="start">
      <header className="hero"><div className="brand" dangerouslySetInnerHTML={{ __html: logo }} /><h1>Make your own font</h1><p>Write, draw or trace your letters. Beezier evens them out, spaces them and gives you a real font to install. It is free, works offline, and your drawings stay on this device.</p></header>
      {!!fonts?.length && <section className="stack" aria-label="Your fonts">
        <h2>Your fonts</h2>
        <div className="fonts">{fonts.map((f) => (
          <article className="fontcard" key={f.id}>
            <button type="button" onClick={() => { location.hash = `#/${f.id}/letters`; }}>
              {f.sample ? <svg className="sample" viewBox={`0 ${-f.sample.base} ${Math.max(f.sample.w, f.sample.h * 1.5)} ${f.sample.h}`} preserveAspectRatio="xMinYMid meet"><path d={f.sample.d} /></svg> : <span className="sample soft">Empty so far</span>}
              <span className="cap"><b>{f.family}</b><small>{f.letters} characters · {ago(f.updated)}</small></span>
            </button>
            <IconButton icon="more" label={`More for ${f.family}`} onClick={() => setMenu(f)} />
          </article>))}</div>
      </section>}
      <section className="stack" aria-label="Start a new font">
        <h2>Start a new font</h2>
        <AlphabetPicker value={sets} onChange={setSets} />
        <div className="ways">
          <Way art="ready" off={none} title="Change a ready-made alphabet" text="A complete font from the first minute. Make it yours, letter by letter." onClick={() => setReady(true)} />
          <Way art="paper" off={none} title="Write on paper" text="Print a page, fill it in, take a photo. All letters are read at once." onClick={() => begin(newProject(name(), null, 'round', sets), 'paper')} />
          <Way art="draw" off={none} title="Draw on screen" text="Brush, lines and shapes, with a faint letter to follow if you like." onClick={() => begin(newProject(name(), null, 'round', sets), 'edit', sets.includes('english') ? 'a' : 'א')} />
          <div className="way"><Art k="open" /><div className="stack" style={{ gap: 6 }}><span><b>Open a file</b><span className="soft">A font (OTF, TTF, WOFF) or a Beezier backup.</span></span><FileButton accept={/Android/.test(navigator.userAgent) ? '' : '.otf,.ttf,.woff,.woff2,.json,.beezier,font/*,application/json'} onFiles={openFile} icon="open">Choose file</FileButton></div></div>
        </div>
      </section>
      <footer className="hint">Open source under the GPL. The fonts you make are yours. Ready-made alphabets come from open source fonts and stay under the SIL Open Font License. <a href="licenses.txt" target="_blank" rel="noreferrer">All licences</a></footer>
      {ready && <Ready onClose={() => setReady(false)} onPick={(p) => begin(p, 'letters')} name={name()} sets={sets} />}
      {menu && <Sheet title={menu.family} onClose={() => setMenu(null)}><ActionList onDone={() => setMenu(null)} items={[
        { label: 'Open', icon: 'open', run: () => { location.hash = `#/${menu.id}/letters`; } },
        { label: 'Make a copy', icon: 'copy', run: async () => { const p = await loadProject(menu.id); if (p) { const c = duplicateProject(p); await saveProject(c, { ...menu, id: c.id, family: c.meta.family, updated: c.updated }); await refresh(); } } },
        { label: 'Download backup', icon: 'finish', hint: 'A file you can open on another device', run: async () => { const p = await loadProject(menu.id); if (p) download(JSON.stringify(p), `${p.meta.family}.beezier`); } },
        { label: 'Delete', icon: 'trash', danger: true, run: () => void erase(menu) },
      ]} /></Sheet>}
    </main>
  );
}
const Art = ({ k }: { k: keyof typeof ART }) => <svg className="art" viewBox="0 0 68 62" aria-hidden="true">{ART[k]}</svg>;
const Way = ({ art, title, text, off, onClick }: { art: keyof typeof ART; title: string; text: string; off: boolean; onClick: () => void }) => <button type="button" className="way" disabled={off} onClick={onClick}><Art k={art} /><span><b>{title}</b><span className="soft">{text}</span></span></button>;
const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString(); };

type Look = (typeof looks)[number];
/** A few letters of a ready-made alphabet, in the scripts that the font uses. */
export const LookArt = ({ l, sets }: { l: Look; sets: readonly SetId[] }) => { const x = l.samples[!sets.includes('hebrew') ? 'english' : sets.includes('english') ? 'both' : 'hebrew']; return <svg className={l.line ? 'lines' : ''} viewBox={`-20 -790 ${x.w + 40} 1060`} aria-hidden="true"><path d={x.d} /></svg>; };
function Ready({ onClose, onPick, name, sets }: { onClose: () => void; onPick: (p: Project) => void; name: string; sets: SetId[] }) {
  const [cap, setCap] = useState<'round' | 'flat'>('round'), [busy, setBusy] = useState('');
  const pick = async (id: string) => { setBusy(id); try { onPick(newProject(name, await loadStarter(id), cap, sets)); } catch (e) { setBusy(''); oops(e); } };
  return (
    <Sheet title="Pick a starting point" onClose={onClose} wide>
      <p className="soft">Your font starts with every letter for {titles(sets)}. You can change all of it later.</p>
      <div className="looks">{looks.map((l) => <button key={l.id} type="button" className="look" disabled={!!busy} onClick={() => void pick(l.id)}><LookArt l={l} sets={sets} /><b>{l.look}</b><small>{busy === l.id ? 'Opening…' : l.line ? 'Editable lines, any thickness' : `From ${l.name}`}</small></button>)}</div>
      <div className="row"><span className="grow">Line ends for “Line letters”</span><Segmented label="Line ends" value={cap} onChange={setCap} options={[{ value: 'round', label: 'Round' }, { value: 'flat', label: 'Straight' }]} /></div>
      <p className="hint"><Icon name="info" size={16} /> These come from open source fonts. A font that still contains their letters stays free to use and share, under the SIL Open Font License.</p>
    </Sheet>
  );
}
