/** Reader preferences, kept in this browser. */
import { useSyncExternalStore } from 'react';

export interface Settings {
  magnifier: boolean;
  scrollbar: boolean;
  textSize: 1 | 2 | 3 | 4 | 5;
  theme: 'system' | 'light' | 'dark';
  fadeMs: number;
}

export const DEFAULTS: Settings = { magnifier: true, scrollbar: true, textSize: 2, theme: 'system', fadeMs: 2000 };
export const KEY = 'advanced-scroll:settings';
export const TEXT_PX = [17, 19, 23, 28, 34] as const;

export function readSettings(raw: string | null): Settings {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<Settings>;
    return {
      magnifier: typeof v.magnifier === 'boolean' ? v.magnifier : DEFAULTS.magnifier,
      scrollbar: typeof v.scrollbar === 'boolean' ? v.scrollbar : DEFAULTS.scrollbar,
      textSize: [1, 2, 3, 4, 5].includes(v.textSize as number) ? v.textSize! : DEFAULTS.textSize,
      theme: v.theme === 'light' || v.theme === 'dark' ? v.theme : 'system',
      fadeMs: typeof v.fadeMs === 'number' && v.fadeMs >= 500 && v.fadeMs <= 20000 ? v.fadeMs : DEFAULTS.fadeMs,
    };
  } catch {
    return DEFAULTS;
  }
}

const storage = () => { try { return window.localStorage; } catch { return null; } };
let current: Settings | null = null;
const listeners = new Set<() => void>();
const get = () => (current ??= readSettings(storage()?.getItem(KEY) ?? null));

export function applySettings(s: Settings = get()) {
  const root = document.documentElement;
  if (s.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = s.theme;
  root.style.setProperty('--book-size', `${TEXT_PX[s.textSize - 1]}px`);
}

export function saveSettings(patch: Partial<Settings>) {
  current = { ...get(), ...patch };
  try { storage()?.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ }
  applySettings(current);
  listeners.forEach(f => f());
}

export function useSettings(): Settings {
  return useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, get, () => DEFAULTS);
}
