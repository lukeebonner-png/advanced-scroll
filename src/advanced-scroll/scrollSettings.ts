/** The Scrolling settings both twin apps share: their model, defaults, reading saved values, and the
 *  fast-scroll trigger they choose. Storage belongs to each app (localStorage here, a cookie there);
 *  these helpers only turn whatever was saved into valid settings, so the two stay in step. */
import { GATE, type GateConfig } from './scrollGate';

export interface ScrollingSettings {
  /** The magnifying fuzz box, however it comes up. */
  magnifier: boolean;
  /** The grabbable handle and the map of divisions. */
  scrollbar: boolean;
  /** Fast manual scrolling (and keyboard page jumps) brings the display up by itself. Default on. */
  fastAutoShow: boolean;
  /** 1 (least sensitive) to 5 (most sensitive). 3 is today's trigger. */
  sensitivity: number;
  /** Seconds the display stays up once you stop. */
  fadeSec: number;
}

export const SCROLLING_DEFAULTS: Readonly<ScrollingSettings> = Object.freeze({
  magnifier: true, scrollbar: true, fastAutoShow: true, sensitivity: 3, fadeSec: 2,
});

export const FADE_MIN = 1, FADE_MAX = 8;
export const SENSITIVITY_MIN = 1, SENSITIVITY_MAX = 5, SENSITIVITY_DEFAULT = 3;

/** The speed, in screen heights per second, that brings the display up at each sensitivity.
 *  3 is GATE.onSpeed exactly (2.55). Lower sensitivities need a faster scroll; higher ones a slower. */
export const SENSITIVITY_ON_SPEED: readonly number[] = Object.freeze([4.5, 3.4, GATE.onSpeed, 1.9, 1.4]);

export const SENSITIVITY_WORDS: readonly string[] = Object.freeze(['Least sensitive', 'Less sensitive', 'Default', 'More sensitive', 'Most sensitive']);

export function clampSensitivity(n: unknown): number {
  return typeof n === 'number' && Number.isInteger(n) && n >= SENSITIVITY_MIN && n <= SENSITIVITY_MAX ? n : SENSITIVITY_DEFAULT;
}

/** The gate for a sensitivity. At the default this is GATE itself, so today's behaviour is unchanged. */
export function gateForSensitivity(level: number): GateConfig {
  const n = clampSensitivity(level);
  if (n === SENSITIVITY_DEFAULT) return GATE;
  const onSpeed = SENSITIVITY_ON_SPEED[n - 1];
  return { ...GATE, onSpeed, offSpeed: onSpeed / 3 };
}

export const secondsLabel = (n: number) => `${n} second${n === 1 ? '' : 's'}`;
export const sensitivityLabel = (n: number) => `${n} · ${SENSITIVITY_WORDS[clampSensitivity(n) - 1]}`;

/** Valid scrolling settings from a saved object (already parsed), field by field; anything missing
 *  or invalid, as in settings saved before a field existed, takes its default. */
export function readScrollingSettings(v: unknown): ScrollingSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = SCROLLING_DEFAULTS;
  return {
    magnifier: typeof o.magnifier === 'boolean' ? o.magnifier : d.magnifier,
    scrollbar: typeof o.scrollbar === 'boolean' ? o.scrollbar : d.scrollbar,
    fastAutoShow: typeof o.fastAutoShow === 'boolean' ? o.fastAutoShow : d.fastAutoShow,
    sensitivity: clampSensitivity(o.sensitivity),
    fadeSec: typeof o.fadeSec === 'number' && Number.isInteger(o.fadeSec) && o.fadeSec >= FADE_MIN && o.fadeSec <= FADE_MAX ? o.fadeSec : d.fadeSec,
  };
}

/** The same, from saved JSON text. */
export function parseScrollingSettings(raw: string | null | undefined): ScrollingSettings {
  try { return readScrollingSettings(JSON.parse(raw ?? '{}')); } catch { return { ...SCROLLING_DEFAULTS }; }
}

export function isScrollingDefault<K extends keyof ScrollingSettings>(s: ScrollingSettings, key: K): boolean {
  return s[key] === SCROLLING_DEFAULTS[key];
}
