import { useEffect, useState } from 'react';
import type { Issue } from '../core/check';
import { STYLES } from '../core/font/styles';
import { creditsOf, isDrawn } from '../core/model/project';
import type { Glyph, Meta } from '../core/model/types';
import { change, go, oops, toast, undo, useApp } from '../store/app';
import { engine } from '../store/engine';
import { Button, download } from './common';
import { Icon } from './icons';
import { FillEmpty } from './Letters';

type Format = 'otf' | 'ttf' | 'woff2';
const MIME = { otf: 'font/otf', ttf: 'font/ttf', woff2: 'font/woff2' };
export function Finish() {
  const p = useApp((s) => s.project!), [issues, setIssues] = useState<Issue[] | null>(null), [fill, setFill] = useState(false), [busy, setBusy] = useState(''), credits = creditsOf(p), drawn = p.order.filter((c) => isDrawn(p, c)).length;
  useEffect(() => { let on = true; const t = setTimeout(() => engine.call<Issue[]>('check').then((r) => on && setIssues(r), oops), 120); return () => { on = false; clearTimeout(t); }; }, [p.glyphs, p.style, p.metrics]);
  const fix = async (list: Issue[]) => {
    setBusy('fix');
    try {
      for (const i of list) { const glyphs = await engine.call<Record<string, Glyph>>('fix', i.id); change((q) => ({ ...q, glyphs: { ...q.glyphs, ...glyphs } }), 'fix'); }
      toast(list.length > 1 ? 'Everything that could be fixed is fixed.' : 'Fixed.', { action: { label: 'Undo', run: undo } });
    } catch (e) { oops(e); }
    setBusy('');
  };
  const meta = (m: Partial<Meta>, key: string) => change((q) => ({ ...q, meta: { ...q.meta, ...m } }), key), file = `${p.meta.family.trim() || 'My Font'}${p.meta.style === 'Regular' ? '' : ` ${p.meta.style}`}`;
  const save = async (format: Format) => {
    setBusy(format);
    try { const f = await engine.call<{ data: Uint8Array<ArrayBuffer>; chars: string[] }>('font', format); download(f.data, `${file}.${format}`, MIME[format]); toast(`${file}.${format} saved, with ${f.chars.length} characters.`); } catch (e) { oops(e); }
    setBusy('');
  };
  const auto = issues?.filter((i) => i.fix && i.id !== 'missing') ?? [];
  return (
    <div className="split">
      <div className="stack">
        <section className="card" aria-busy={!issues}>
          <div className="row"><h2 className="grow">Font check</h2>{auto.length > 1 && <Button disabled={!!busy} icon="sparkle" onClick={() => void fix(auto)}>Fix all {auto.length}</Button>}</div>
          {!issues ? <p className="soft">Checking your letters…</p> : !drawn ? <p className="soft">Draw at least one letter first, then come back here.</p> : <div>{!issues.some((i) => i.level === 'fix') && <div className="issue good"><Icon name="check" /><b>{issues.length ? 'Your font is ready. Good to know:' : 'Everything looks good. Your font is ready.'}</b></div>}{issues.map((i) => (
            <div key={i.id} className={`issue ${i.level}`}><Icon name={i.level === 'fix' ? 'alert' : 'info'} /><b>{i.title}</b>
              <div className="stack" style={{ gap: 8 }}><p className="soft">{i.detail}</p>
                <div className="minis">{i.chars.slice(0, 16).map((c) => <button key={c} type="button" onClick={() => go('edit', c)} aria-label={`Open ${c}`}>{c}</button>)}{i.chars.length > 16 && <span>+{i.chars.length - 16}</span>}</div>
                {i.fix && <div className="row"><Button disabled={!!busy} onClick={() => (i.id === 'missing' ? setFill(true) : void fix([i]))}>{i.fix}</Button></div>}</div>
            </div>))}</div>}
        </section>
        <section className="card">
          <h2>Download</h2>
          <div className="big">
            <Get first name="Font for your devices" text="OTF. Best for computers, tablets and design apps." busy={busy === 'otf'} off={!drawn || !!busy} onClick={() => void save('otf')} />
            <Get name="Older programs" text="TTF. If the first one is not accepted." busy={busy === 'ttf'} off={!drawn || !!busy} onClick={() => void save('ttf')} />
            <Get name="Websites" text="WOFF2. Small and fast to load." busy={busy === 'woff2'} off={!drawn || !!busy} onClick={() => void save('woff2')} />
            <Get name="Backup" text="Keep it, or go on working on another device." off={false} onClick={() => download(JSON.stringify(p), `${file}.beezier`, 'application/json')} />
          </div>
          <Install />
        </section>
      </div>
      <section className="card">
        <h2>About your font</h2>
        <label className="field"><span>Name</span><input className="input" value={p.meta.family} maxLength={60} onChange={(e) => meta({ family: e.target.value }, 'family')} onBlur={() => { if (!p.meta.family.trim()) meta({ family: 'My Font' }, 'family'); }} /></label>
        <label className="field"><span>Style</span><select className="input" value={p.meta.style} onChange={(e) => meta({ style: e.target.value }, 'style')}>{STYLES.map((s) => <option key={s}>{s}</option>)}</select><small>Making a bold version too? Copy the font, make it heavier and choose Bold here. Programs then show them as one family.</small></label>
        <label className="field"><span>Your name</span><input className="input" value={p.meta.designer} maxLength={80} placeholder="Optional" onChange={(e) => meta({ designer: e.target.value }, 'designer')} /><small>Stored inside the font file as its designer.</small></label>
        {credits.length ? <div className="stack" style={{ gap: 6 }}><b>Licence: {credits.every((c) => !c.license) ? 'SIL Open Font License' : 'from the original font'}</b><p className="soft">Some letters come from {credits.map((c) => c.name).join(' and ')}. Everyone may use, share and change your font, also for paid work, but not sell the font file by itself. Credit is added for you. Once you have drawn every letter yourself, you can choose any licence.</p></div>
          : <><label className="field"><span>Who may use it?</span><select className="input" value={p.meta.license} onChange={(e) => meta({ license: e.target.value as Meta['license'] }, 'license')}><option value="OFL">Everyone, and changes stay open (Open Font License)</option><option value="CC0">Everyone, no conditions (public domain)</option><option value="personal">Personal use only</option><option value="custom">My own terms</option></select></label>
            {p.meta.license === 'custom' && <label className="field"><span>Your terms</span><textarea className="input" rows={3} value={p.meta.licenseText} onChange={(e) => meta({ licenseText: e.target.value }, 'terms')} /></label>}</>}
      </section>
      {fill && <FillEmpty chars={p.order.filter((c) => !isDrawn(p, c))} onClose={() => setFill(false)} />}
    </div>
  );
}
const Get = ({ name, text, first, busy, off, onClick }: { name: string; text: string; first?: boolean; busy?: boolean; off: boolean; onClick: () => void }) => <button type="button" className={`dl ${first ? 'first' : ''}`} disabled={off} onClick={onClick}><Icon name="finish" /><span><b>{busy ? 'Preparing…' : name}</b><small>{text}</small></span></button>;

const HELP: [string, RegExp, string][] = [
  ['Windows', /Windows/, 'Double-click the downloaded OTF file and choose Install. Restart programs that were open.'],
  ['Mac', /Macintosh/, 'Double-click the downloaded OTF file and choose Install in Font Book.'],
  ['iPhone and iPad', /iPhone|iPad/, 'iOS installs fonts through an app from the App Store that can install fonts. Open the OTF file with it. Design apps such as Canva or Procreate can also import the file directly.'],
  ['Android', /Android/, 'Most Android phones do not add fonts for the whole system. Import the OTF or TTF file inside the app you design in.'],
  ['Linux', /X11|Linux/, 'Open the file and choose Install, or copy it to the folder .local/share/fonts in your home folder.'],
];
function Install() {
  const mine = HELP.find((h) => h[1].test(navigator.userAgent))?.[0];
  return <div className="help"><h3>How to install it</h3>{[...HELP].sort((a, b) => +(b[0] === mine) - +(a[0] === mine)).map(([n, , t]) => <details key={n} open={n === mine}><summary>{n}</summary><p className="soft">{t}</p></details>)}</div>;
}
