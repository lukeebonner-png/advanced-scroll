/** Like any scroll bar, the book follows the thumb while it is held: one jump at a time, always to the
 *  latest place. A jump that has to wait (see REPLACE_DWELL_MS) asks `latest` when the wait is over and
 *  goes where the thumb points then, so a thumb that never rests still moves the book. */
import type { ScrubTarget } from './pageScrub';
import type { JumpOpts } from './sectionReach';

export function createThumbChase(host: {
  jump(target: ScrubTarget, opts: JumpOpts): Promise<boolean>;
  /** Where the thumb points now; null before it has been dragged. */
  latest(): ScrubTarget | null;
  /** How the thumb stands as a jump sets off. */
  state(): { held: boolean; glide: boolean };
}) {
  let want: ScrubTarget | null = null, at = '', run: Promise<void> | null = null;
  return {
    /** Forget the section last jumped to (a new drag). */
    reset() { at = ''; },
    follow(target: ScrubTarget): Promise<void> {
      want = target;
      if (!run) run = (async () => {
        await Promise.resolve(); // start after run is set, so a pass with nothing new still clears it
        try {
          while (want) {
            const next: ScrubTarget = want;
            want = null;
            // One jump per section: once it is on the page the book's own glide carries the drag to the page.
            if (next.id === at) continue;
            at = next.id;
            const latest = () => {
              const now = host.latest() ?? next;
              at = now.id;
              if (want?.id === at) want = null;
              return now;
            };
            try {
              if ((await host.jump(next, { ...host.state(), latest })) === false) at = '';
            } catch { at = ''; } // a failed load: the next move retries
          }
        } finally { run = null; }
      })();
      return run;
    },
  };
}
