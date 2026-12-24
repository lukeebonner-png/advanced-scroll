/** A scroll that is moving through the pages brings up the Whole Book's page display; a finger
 *  reading its way down the page, or a tiny nudge, does not. Speed is counted in screen heights per
 *  second so it feels the same on any phone, smoothed over recent frames, and has to hold for a
 *  short moment. Two thresholds (a higher one to appear, a lower one to stay) keep it from
 *  flickering as the speed wavers. */
export interface GateConfig {
  /** Smoothed speed that brings the display up, in screen heights per second. */
  onSpeed: number;
  /** Once up, the display stays while the smoothed speed is at least this. */
  offSpeed: number;
  /** How long the speed must stay at or above onSpeed before the display appears, in ms. */
  sustainMs: number;
  /** Smoothing time constant of the speed, in ms. */
  tauMs: number;
  /** A pause longer than this starts a fresh gesture, in ms. */
  gapMs: number;
  /** One step bigger than this many screens in a single event is the page jumping, not the reader scrolling. */
  jumpScreens: number;
  /** Faster than this, in screen heights per second, a big step is a layout jump. A flick the
   *  browser saved up after the app was away is just as far, but only as fast as a finger. */
  jumpSpeed: number;
  /** The fast pace must also cover this many screens, so a short casual move never opens the magnifier. */
  minScreens: number;
}

// A little over two and a half screens a second, held long enough to cover most of a screen.
// Turning a page stays under about one screen a second, and a casual move that only crosses a
// short stretch dies before the magnifier appears.
export const GATE: GateConfig = { onSpeed: 2.55, offSpeed: 0.85, sustainMs: 200, tauMs: 70, gapMs: 250, jumpScreens: 2.5, jumpSpeed: 48, minScreens: 0.8 };

export interface GateState { t: number; y: number; ema: number; fastSince: number | null; fastY: number | null }
export interface GateSample { t: number; y: number; vh: number }
export interface GateResult { state: GateState; /** the speed has been high long enough to show */ fast: boolean; /** the speed is still above the stay threshold */ active: boolean }

export function newGate(): GateState | null { return null; }

/** Feed one scroll sample (time in ms, scroll position in px, viewport height in px). */
export function gateStep(prev: GateState | null, s: GateSample, cfg: GateConfig = GATE): GateResult {
  const vh = Math.max(1, s.vh);
  if (prev && s.t === prev.t) return { state: prev, fast: false, active: prev.ema >= cfg.offSpeed };
  if (!prev || s.t < prev.t) {
    const state = { t: s.t, y: s.y, ema: 0, fastSince: null, fastY: null };
    return { state, fast: false, active: false };
  }
  const dt = s.t - prev.t;
  const step = Math.abs(s.y - prev.y) / vh;
  const v = step / (dt / 1000);
  // A layout jump covers several screens in one instant. A flick delivered as one step after
  // returning — the frames were missed while the app was away — is just as far, but not that fast.
  if (step > cfg.jumpScreens && dt <= cfg.gapMs && v > cfg.jumpSpeed) {
    return { state: { t: s.t, y: s.y, ema: 0, fastSince: null, fastY: null }, fast: false, active: false };
  }
  const fresh = dt > cfg.gapMs;
  const alpha = fresh ? 1 : 1 - Math.exp(-dt / cfg.tauMs);
  const base = fresh ? 0 : prev.ema;
  const ema = base + alpha * (v - base);
  const carried = !fresh && prev.ema >= cfg.onSpeed;
  // A frame that merely crosses the line starts the clock now. A single step that was already
  // fast for the whole sustain time (a flick delivered late) has been fast since it began.
  const fastSince = ema >= cfg.onSpeed ? (carried ? (prev.fastSince ?? s.t) : (dt >= cfg.sustainMs ? s.t - dt : s.t)) : null;
  const fastY = ema >= cfg.onSpeed ? (carried && prev.fastY != null ? prev.fastY : prev.y) : null;
  const state = { t: s.t, y: s.y, ema, fastSince, fastY };
  const held = fastSince != null && s.t - fastSince >= cfg.sustainMs;
  const far = fastY != null && Math.abs(s.y - fastY) / vh >= cfg.minScreens;
  return { state, fast: held && far, active: ema >= cfg.offSpeed };
}
