import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScrubTarget } from '../src/advanced-scroll';
import { REPLACE_DWELL_MS, type JumpOpts } from '../src/advanced-scroll/sectionReach';
import { createThumbChase } from '../src/advanced-scroll/thumbChase';

const at = (n: number): ScrubTarget => ({ id: `s${n}`, page: String(n) });

/** A reader like the apps': a far section waits out the dwell, then loads where the thumb points. */
function setUp() {
  let thumb: ScrubTarget | null = null;
  const loaded: string[] = [];
  const jump = vi.fn(async (target: ScrubTarget, opts: JumpOpts) => {
    if (opts.held) {
      await new Promise<void>(r => setTimeout(r, REPLACE_DWELL_MS));
      target = opts.latest?.() ?? target;
    }
    loaded.push(target.id);
    return true;
  });
  const chase = createThumbChase({ jump, latest: () => thumb, state: () => ({ held: true, glide: false }) });
  const drag = (n: number) => { thumb = at(n); void chase.follow(thumb); };
  return { loaded, jump, drag };
}

describe('the held thumb', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  for (const [way, section] of [['down', (k: number) => k], ['back up', (k: number) => 101 - k]] as const) {
    it(`moves the window all through a drag ${way} that never rests`, async () => {
      const { loaded, drag } = setUp();
      for (let k = 1; k <= 100; k++) { // a new section every frame
        drag(section(k));
        await vi.advanceTimersByTimeAsync(16);
        if (k >= 16) expect(Math.abs(section(k) - Number(loaded.at(-1)!.slice(1)))).toBeLessThanOrEqual(2 * REPLACE_DWELL_MS / 16);
      }
      expect(loaded.length).toBeGreaterThanOrEqual(10);
      await vi.advanceTimersByTimeAsync(500);
      expect(loaded.at(-1)).toBe(`s${section(100)}`);
    });
  }

  it('loads once for a sweep shorter than the wait, where it ended', async () => {
    const { loaded, drag } = setUp();
    for (const n of [10, 20, 30]) { drag(n); await vi.advanceTimersByTimeAsync(16); }
    await vi.advanceTimersByTimeAsync(500);
    expect(loaded).toEqual(['s30']);
  });

  it('goes back to the section it set off for when the thumb returns to it', async () => {
    const { loaded, drag } = setUp();
    drag(10);
    await vi.advanceTimersByTimeAsync(16);
    drag(20);
    await vi.advanceTimersByTimeAsync(200);
    drag(10);
    await vi.advanceTimersByTimeAsync(500);
    expect(loaded).toEqual(['s20', 's10']);
  });
});
