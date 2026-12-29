import { createRoot } from 'react-dom/client';
import './ui/styles.css';
import { App } from './ui/App';
import { flush, route } from './store/app';

window.addEventListener('hashchange', () => void route());
// Phones may close a tab without warning; save whenever the app goes to the background.
document.addEventListener('visibilitychange', () => { if (document.hidden) void flush(); });
window.addEventListener('beforeunload', () => void flush());
void route();
createRoot(document.getElementById('root')!).render(<App />);
