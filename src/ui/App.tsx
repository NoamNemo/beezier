import { Component, lazy, ReactNode, Suspense, useEffect, useState } from 'react';
import { change, flush, go, redo, Screen, undo, useApp } from '../store/app';
import { Button, IconButton, Sheet, Toasts } from './common';
import { Home } from './Home';
import { Icon, IconName } from './icons';
import { Letters } from './Letters';
import { StyleScreen } from './StyleScreen';
import { TryScreen } from './TryScreen';

const Editor = lazy(() => import('./editor/Editor').then((m) => ({ default: m.Editor })));
const Paper = lazy(() => import('./Paper').then((m) => ({ default: m.Paper })));
const Finish = lazy(() => import('./Finish').then((m) => ({ default: m.Finish })));
const TABS: { id: Screen; label: string; icon: IconName }[] = [
  { id: 'letters', label: 'Letters', icon: 'letters' }, { id: 'style', label: 'Style', icon: 'style' }, { id: 'try', label: 'Try it', icon: 'text' }, { id: 'paper', label: 'Paper', icon: 'paper' }, { id: 'finish', label: 'Finish', icon: 'finish' },
];
/** If a screen breaks, the drawings are still there: save them and offer a way back. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch() { void flush(); }
  render() {
    if (!this.state.broken) return this.props.children;
    return <main className="busy"><h1>Something went wrong</h1><p className="soft">Your letters are saved on this device.</p><Button kind="main" onClick={() => { location.hash = '#/'; location.reload(); }}>Back to your fonts</Button></main>;
  }
}
export function App() { return <Safe><Main /></Safe>; }
function Main() {
  const screen = useApp((s) => s.screen), loading = useApp((s) => s.loading), open = useApp((s) => !!s.project);
  useKeys();
  if (loading) return null;
  if (screen === 'home' || !open) return <><Home /><Toasts /></>;
  return (
    <Suspense fallback={<div className="busy">Opening…</div>}>
      {screen === 'edit' ? <Editor /> : (
        <div className="shell">
          <TopBar />
          <nav className="nav" aria-label="Main">{TABS.map((t) => <button key={t.id} type="button" className={t.id === screen ? 'on' : ''} aria-current={t.id === screen ? 'page' : undefined} onClick={() => go(t.id)}><Icon name={t.icon} />{t.label}</button>)}</nav>
          <main className="page">{screen === 'letters' ? <Letters /> : screen === 'style' ? <StyleScreen /> : screen === 'try' ? <TryScreen /> : screen === 'paper' ? <Paper /> : <Finish />}</main>
        </div>
      )}
      <Toasts />
    </Suspense>
  );
}
function TopBar() {
  const name = useApp((s) => s.project!.meta.family), style = useApp((s) => s.project!.meta.style), saved = useApp((s) => s.saved), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length), [rename, setRename] = useState(false);
  return (
    <header className="topbar">
      <IconButton icon="home" label="All fonts" onClick={() => go('home')} />
      <button type="button" className="name" onClick={() => setRename(true)} title="Rename this font"><b>{name}{style !== 'Regular' ? ` ${style}` : ''}</b><small>{saved ? 'Saved on this device' : 'Saving…'}</small></button>
      <IconButton icon="undo" label="Undo" disabled={!past} onClick={undo} />
      <IconButton icon="redo" label="Redo" disabled={!future} onClick={redo} />
      {rename && <Rename onClose={() => setRename(false)} />}
    </header>
  );
}
function Rename({ onClose }: { onClose: () => void }) {
  const [v, set] = useState(useApp.getState().project!.meta.family);
  const save = () => { if (v.trim()) change((p) => ({ ...p, meta: { ...p.meta, family: v.trim().slice(0, 60) } })); onClose(); };
  return <Sheet title="Name your font" onClose={onClose} footer={<Button kind="main" onClick={save}>Save name</Button>}><form onSubmit={(e) => { e.preventDefault(); save(); }}><input className="input" value={v} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => set(e.target.value)} aria-label="Font name" maxLength={60} /></form><p className="hint">This is the name people will see in their font menu.</p></Sheet>;
}
function useKeys() {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches?.('input:not([type=range]):not([type=checkbox]), textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
}
