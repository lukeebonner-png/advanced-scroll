/** One place that decides which long section paints its next slice in each frame. Several sections can
 *  be arriving at once (a drag across a run of heavy ones brings them on one after another), and each
 *  painting a slice of its own in every frame would add up to one long frame. Here only one section is
 *  served per frame, the one the scroll bar points at first, then the earliest in the document, and a frame
 *  that ran long gets a single slice next time (see frameBudget). */
import { frameBudget } from './sectionReach';

export interface StreamJob {
  id: string;
  /** Place in the document; earlier sections are served first. */
  order: number;
  /** Paint more slices, about `budget` cost's worth and at least one (see frameBudget, slicesWithin). */
  step(budget: number): void;
}

export interface StreamQueue {
  add(job: StreamJob): () => void;
  /** The section the scroll bar is pointing at (served first), or null. */
  focus(id: string | null): void;
  /** Whether the scroll bar is held or settling. */
  held(on: boolean): void;
  /** One frame at time `now` (ms). Exposed so a test can drive it. */
  frame(now: number): void;
  size(): number;
}

/** The job to serve: the focused section's, else the earliest in the document. */
export function pickJob(jobs: Iterable<StreamJob>, focus: string | null): StreamJob | null {
  let best: StreamJob | null = null;
  for (const j of jobs) {
    if (focus != null && j.id === focus) return j;
    if (!best || j.order < best.order) best = j;
  }
  return best;
}

export function makeStreamQueue(schedule: (cb: (now: number) => void) => number, cancel: (id: number) => void): StreamQueue {
  const jobs = new Set<StreamJob>();
  let focusId: string | null = null, held = false, raf = 0, last = 0, lastMs = 16;
  const loop = (now: number) => {
    raf = 0;
    q.frame(now);
    if (jobs.size) raf = schedule(loop);
  };
  const q: StreamQueue = {
    add(job) {
      jobs.add(job);
      if (!raf) { last = 0; raf = schedule(loop); }
      return () => { jobs.delete(job); if (!jobs.size && raf) { cancel(raf); raf = 0; } };
    },
    focus(id) { focusId = id; },
    held(on) { held = on; },
    frame(now) {
      // How long the last frame took, from the gap between this frame and the one before.
      if (last) lastMs = now - last;
      last = now;
      const job = pickJob(jobs, focusId);
      if (job) job.step(frameBudget(held, lastMs));
    },
    size: () => jobs.size,
  };
  return q;
}

let shared: StreamQueue | null = null;
/** The app's queue, on animation frames. */
export function streamQueue(): StreamQueue {
  return shared ??= makeStreamQueue(cb => requestAnimationFrame(cb), id => cancelAnimationFrame(id));
}
