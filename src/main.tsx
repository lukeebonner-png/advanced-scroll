import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/500.css';
import '@fontsource/eb-garamond/600.css';
import './styles.css';
import './advanced-scroll/engine.css';
import './advanced-scroll/scrollSettings.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applySettings } from './lib/settings';
import { watchInstall } from './lib/install';

applySettings();
watchInstall();

// Keeps the light app shell available offline; preview documents are never stored by it.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* offline shell unavailable */ }); });
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
