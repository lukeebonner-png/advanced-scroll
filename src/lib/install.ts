/** Installing as an app: the browser's own install prompt, caught early, and whether we already run installed. */
import { useSyncExternalStore } from 'react';

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(f => f());

/** Call once at start-up, so a prompt offered before the install page opens is not lost. */
export function watchInstall() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e as InstallPromptEvent; notify(); });
  window.addEventListener('appinstalled', () => { installed = true; deferred = null; notify(); });
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const canPromptInstall = () => deferred !== null;
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(subscribe, canPromptInstall, () => false);
}

/** Shows the browser's install dialog. Resolves to true when the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const p = deferred;
  if (!p) return false;
  deferred = null;
  notify();
  try {
    await p.prompt();
    return (await p.userChoice).outcome === 'accepted';
  } catch { return false; }
}

export function isStandalone(): boolean {
  if (installed) return true;
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  } catch { /* older browsers */ }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
export function useStandalone(): boolean {
  return useSyncExternalStore(subscribe, isStandalone, () => false);
}

export type Platform = 'ios' | 'android-chrome' | 'android-other' | 'desktop';

export function detectPlatform(ua: string = navigator.userAgent, touchPoints: number = navigator.maxTouchPoints ?? 0): Platform {
  const iPadOS = /Macintosh/.test(ua) && touchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios';
  if (/Android/.test(ua)) return /Chrome\//.test(ua) && !/SamsungBrowser|Firefox|EdgA|OPR|DuckDuckGo/.test(ua) ? 'android-chrome' : 'android-other';
  return 'desktop';
}
