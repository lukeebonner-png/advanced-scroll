import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/500.css';
import '@fontsource/eb-garamond/600.css';
import './styles.css';
import './advanced-scroll/engine.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applySettings } from './lib/settings';

applySettings();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
