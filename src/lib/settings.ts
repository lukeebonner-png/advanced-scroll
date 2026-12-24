/** Settings, kept on this device only. */
import { useSyncExternalStore } from 'react';

export type TextSize = 'device' | 1 | 2 | 3 | 4 | 5;
export type Appearance = 'device' | 'light' | 'dark';

export interface Settings {
  magnifier: boolean;
  scrollbar: boolean;
  textSize: TextSize;
  appearance: Appearance;
  /** seconds the magnifier stays up once you stop */
  fadeSec: number;
}

export const DEFAULTS: Settings = { magnifier: true, scrollbar: true, textSize: 'device', appearance: 'device', fadeSec: 2 };
/** v2: text size now starts at Match device, so choices saved by the first version are not carried over. */
export const KEY = 'advanced-scroll:settings:v2';
/** Sizes 1–5, as in Common Prayer. */
export const TEXT_PX = [17, 19, 25, 33, 40] as const;
export const FADE_MIN = 1, FADE_MAX = 8;

export function readSettings(raw: string | null): Settings {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<Settings>;
    return {
      magnifier: typeof v.magnifier === 'boolean' ? v.magnifier : DEFAULTS.magnifier,
      scrollbar: typeof v.scrollbar === 'boolean' ? v.scrollbar : DEFAULTS.scrollbar,
      textSize: v.textSize === 'device' || (typeof v.textSize === 'number' && [1, 2, 3, 4, 5].includes(v.textSize)) ? v.textSize : DEFAULTS.textSize,
      appearance: v.appearance === 'light' || v.appearance === 'dark' ? v.appearance : 'device',
      fadeSec: typeof v.fadeSec === 'number' && Number.isInteger(v.fadeSec) && v.fadeSec >= FADE_MIN && v.fadeSec <= FADE_MAX ? v.fadeSec : DEFAULTS.fadeSec,
    };
  } catch {
    return DEFAULTS;
  }
}

export const secondsLabel = (n: number) => `${n} second${n === 1 ? '' : 's'}`;

const storage = () => { try { return window.localStorage; } catch { return null; } };
let current: Settings | null = null;
const listeners = new Set<() => void>();
const get = () => (current ??= readSettings(storage()?.getItem(KEY) ?? null));

/** data-theme and data-text on <html>; Match device leaves them off. */
export function applySettings(s: Settings = get()) {
  const root = document.documentElement;
  if (s.appearance === 'device') delete root.dataset.theme;
  else root.dataset.theme = s.appearance;
  if (s.textSize === 'device') delete root.dataset.text;
  else root.dataset.text = String(s.textSize);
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
