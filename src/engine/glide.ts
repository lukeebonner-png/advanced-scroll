/** One smoothing for the app: a jerky pointer or a low-resolution step eases toward where it
 *  should be, and then sits there. The same time constant is used for the magnifier and for the
 *  document, so the two move with the same calm. A short constant stays faithful to the finger; it only
 *  takes the pixel jitter out. */
export const GLIDE_MS = 48;

/** Move `current` toward `target` over `dt` milliseconds. */
export function glideToward(current: number, target: number, dt: number, tau = GLIDE_MS): number {
  if (!(dt > 0) || !(tau > 0)) return target;
  const next = current + (target - current) * (1 - Math.exp(-dt / tau));
  return Math.abs(target - next) < 0.25 ? target : next;
}

/** Two of the same glide in a row, each half as long: the same overall lag as one glide of `tau`, but
 *  its speed changes smoothly. A single glide answers each new finger position with an instant jump
 *  in speed that then decays (every frame about 30% slower than the last at 60Hz), so when finger
 *  moves arrive at a different rate from frames, or the aim bends at a heading, a fast-moving list
 *  steps long-short-long-short: the judder. The second stage takes that sawtooth out. `s` carries
 *  both stages between frames; the returned value is the one to draw. */
export interface Follow { mid: number; out: number }
export function followSmooth(s: Follow, target: number, dt: number, tau = GLIDE_MS): number {
  if (!(dt > 0) || !(tau > 0)) { s.mid = s.out = target; return target; }
  const k = 1 - Math.exp(-dt / (tau / 2));
  s.mid += (target - s.mid) * k;
  s.out += (s.mid - s.out) * k;
  if (Math.abs(target - s.mid) < 0.25 && Math.abs(target - s.out) < 0.25) s.mid = s.out = target;
  return s.out;
}
/** Start a follower already at rest on `at`. */
export function followAt(s: Follow, at: number): number { s.mid = s.out = at; return at; }
