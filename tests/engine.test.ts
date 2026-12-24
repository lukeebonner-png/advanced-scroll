import { describe, expect, it } from 'vitest';
import { tidyOutline } from '../src/engine/bookOutline';
import { followSmooth } from '../src/advanced-scroll/glide';
import { buildRibbon, layoutRibbon, NAME_GAP, ribbonFocus, ribbonHere, ribbonOrdinal } from '../src/advanced-scroll/pageLoupe';
import { buildRail, partAt, placeFitted, placeTitles, spreadLabels, thumbClearance } from '../src/advanced-scroll/pageRail';
import { buildScrub, fractionAtOffset, fractionOf, pageLabel, pageOrdinal, targetAt, thumbOffset, thumbTopForPointer } from '../src/advanced-scroll/pageScrub';
import type { SubsectionEntry } from '../src/engine/schema';
import { GATE, gateStep, type GateState } from '../src/advanced-scroll/scrollGate';
import { BRIDGE_COST, frameBudget, prefetchPlan, reachPlan, sliceBy, slicesWithin } from '../src/advanced-scroll/sectionReach';
import { makeStreamQueue } from '../src/advanced-scroll/streamQueue';
import { reserveTop, worstHeader } from '../src/advanced-scroll/trackReserve';

const entry = (label: string, pos: number, level: 0 | 1 | 2 | 3 = 2): SubsectionEntry => ({ id: 's1', label, pageIndex: Math.floor(pos), pageLabel: String(Math.floor(pos) + 1), ratio: pos / 100, level });

const sections = [{ id: 'a', start: 1, end: 40, group: 'one' }, { id: 'b', start: 41, end: 100, group: 'two' }];

describe('pageScrub', () => {
  it('maps the thumb and back', () => {
    expect(thumbOffset(0.5, 656, 56)).toBe(300);
    expect(fractionAtOffset(300, 656, 56)).toBe(0.5);
    expect(thumbTopForPointer(340, 20, 20, 656, 56)).toBe(300);
  });
  it('spans every page once', () => {
    const scrub = buildScrub(sections);
    expect(scrub.total).toBe(100);
    expect(targetAt(scrub, 0)).toEqual({ id: 'a', page: '1' });
    expect(targetAt(scrub, 1)).toEqual({ id: 'b', page: '100' });
    expect(fractionOf(scrub, 'b', '41')).toBeCloseTo(40 / 99, 5);
    expect(pageLabel(pageOrdinal('7')!)).toBe('7');
  });
});

describe('pageLoupe', () => {
  const marks = buildRibbon(sections, { a: 'first', b: '' }, { a: [{ p: '3', t: 'x', l: 1 }], b: [{ p: '50', t: 'y', l: 2 }] }).marks;
  it('gives a stretch that only carries on no line of its own', () => {
    expect(marks.map(m => m.t)).toEqual(['one', 'first', 'x', 'two', 'y']);
  });
  it('never lets two names touch', () => {
    const lay = layoutRibbon(marks, marks.map(() => 38));
    for (let i = 1; i < marks.length; i++) expect(lay.tops[i]).toBeGreaterThanOrEqual(lay.tops[i - 1] + 38 + NAME_GAP);
  });
  it('slides continuously and inverts', () => {
    const at = marks.map((m, i) => ({ y: m.y, ord: m.ord + i * 0.01 }));
    const y = ribbonFocus(at, 30);
    expect(y).toBeGreaterThan(ribbonFocus(at, 20));
    expect(ribbonOrdinal(at, y, 0, 0)).toBeCloseTo(30, 1);
    expect(ribbonHere(at, 1000)).toBe(marks.length - 1);
  });
});

describe('pageRail', () => {
  const rail = buildRail(sections);
  it('makes a band per division', () => {
    expect(rail.parts.map(p => p.name)).toEqual(['One', 'Two']);
    expect(partAt(rail, 'b', '60')).toBe(1);
  });
  it('spreads names and steps them aside', () => {
    const tops = spreadLabels([10, 12], [20, 20], 100, 4);
    expect(tops[1] - tops[0]).toBeGreaterThanOrEqual(24);
    expect(placeTitles([10, 90], [20, 20], 100)).toEqual([0, 80]);
    expect(thumbClearance(90, 110, 100, 56, 40)).toBe(40);
    expect(thumbClearance(300, 320, 100, 56, 40)).toBe(0);
  });
});

describe('bookOutline', () => {
  it('drops repeats and crowding', () => {
    const many = [entry('Title', 0), entry('Title', 1), ...[1, 2, 3, 4, 5, 6].map(i => entry(`h${i}`, 2 + i / 10))];
    const out = tidyOutline(many);
    expect(out.filter(e => e.label === 'Title')).toHaveLength(1);
    expect(out.filter(e => e.pageIndex === 2)).toHaveLength(4);
  });
});

describe('sectionReach, streamQueue, trackReserve, glide', () => {
  it('extends for near or light targets and replaces for far ones', () => {
    expect(reachPlan(2, 1, 3, true)).toBe('have');
    expect(reachPlan(5, 1, 3, false)).toBe('extend-down');
    expect(reachPlan(8, 1, 3, false, new Array(20).fill(10))).toBe('extend-down');
    expect(reachPlan(8, 1, 3, false, new Array(20).fill(BRIDGE_COST))).toBe('replace');
    expect(prefetchPlan(new Array(10).fill(1), 2, 3, () => false)).toEqual([4, 5, 1]);
    expect(slicesWithin([200, 200, 200], 0, 450)).toBe(2);
    expect(frameBudget(false, 8)).toBe(1);
  });
  it('serves the focused job first', () => {
    const served: string[] = [];
    const q = makeStreamQueue(() => 1, () => {});
    q.add({ id: 'a', order: 0, step: () => served.push('a') });
    q.add({ id: 'b', order: 1, step: () => served.push('b') });
    q.frame(0);
    q.focus('b');
    q.frame(16);
    expect(served).toEqual(['a', 'b']);
  });
  it('reserves the tallest header', () => {
    expect(worstHeader({ a: 40, b: 62 })).toEqual({ id: 'b', height: 62 });
    expect(reserveTop(61.2)).toBe(62);
  });
  it('slices a long run at places it may end', () => {
    expect(sliceBy([1, 2, 3, 4], 3, n => n, n => n !== 2)).toEqual([[1, 2, 3], [4]]);
  });
  it('glides to rest', () => {
    const s = { mid: 0, out: 0 };
    for (let i = 0; i < 80; i++) followSmooth(s, 100, 16);
    expect(s.out).toBeCloseTo(100, 0);
  });
});

describe('scrollGate', () => {
  const run = (px: number, frames: number) => {
    let state: GateState = { t: 0, y: 0, ema: 0, fastSince: null, fastY: null }, fast = false;
    for (let i = 1; i < frames; i++) { const r = gateStep(state, { t: i * 16, y: i * px, vh: 800 }, GATE); state = r.state; fast ||= r.fast; }
    return fast;
  };
  it('opens for a fast scroll, not for reading', () => {
    expect(run(60, 40)).toBe(true);
    expect(run(5, 40)).toBe(false);
  });
});

describe('placeFitted', () => {
  const heights = [20, 20, 20, 20, 20];
  /** Every title on the track, none overlapping, none but the highlighted one in the band. */
  const check = (out: { tops: number[]; band: [number, number] }, hs: number[], span: number, focus: number) => {
    const [top, bottom] = out.band;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(span);
    out.tops.forEach((y, i) => {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + hs[i]).toBeLessThanOrEqual(span + 1e-6);
      if (i) expect(y).toBeGreaterThanOrEqual(out.tops[i - 1] + hs[i - 1] - 1e-6);
      if (i !== focus) expect(Math.min(y + hs[i], bottom) - Math.max(y, top)).toBeLessThanOrEqual(1e-6);
    });
    expect(out.tops[focus]).toBeGreaterThanOrEqual(top - 1e-6);
    expect(out.tops[focus] + hs[focus]).toBeLessThanOrEqual(bottom + 1e-6);
  };
  const centres = (strips: [number, number][]) => strips.map(([a, b]) => (a + b) / 2);
  const run = (strips: [number, number][], focus: number, span = 400) => {
    const out = placeFitted(centres(strips), heights, span, focus, { top: strips[focus][0], bottom: strips[focus][1] });
    check(out, heights, span, focus);
    return out;
  };
  it('is the strip itself when the part is taller than its title', () => {
    expect(run([[0, 60], [60, 120], [120, 280], [280, 340], [340, 400]], 2).band).toEqual([120, 280]);
  });
  it('centres the title on a short part away from the ends', () => {
    const out = run([[0, 120], [120, 196], [196, 204], [204, 300], [300, 400]], 2);
    expect(out.band).toEqual([190, 210]);
    expect(out.tops[2]).toBe(190);
  });
  it('pins the title’s bottom to a short last part’s bottom', () => {
    expect(run([[0, 100], [100, 200], [200, 300], [300, 392], [392, 400]], 4).band).toEqual([380, 400]);
  });
  it('pins the title’s top to a short first part’s top', () => {
    expect(run([[0, 6], [6, 100], [100, 200], [200, 300], [300, 400]], 0).band).toEqual([0, 20]);
  });
  it('pins to the part’s edge near an end where the titles beyond still fit', () => {
    expect(run([[0, 250], [250, 300], [300, 366], [366, 372], [372, 400]], 3).band).toEqual([352, 372]);
  });
  it('lifts the band only as far as the titles below need', () => {
    expect(run([[0, 300], [300, 340], [340, 390], [390, 395], [395, 400]], 3).band).toEqual([352, 372]);
    expect(run([[0, 300], [300, 340], [340, 390], [390, 395], [395, 400]], 2).band).toEqual([324, 344]);
  });
  it('shunts colliding neighbours out of the band', () => {
    const out = run([[0, 190], [190, 195], [195, 205], [205, 210], [210, 400]], 2);
    expect(out.tops).toEqual([expect.any(Number), 162, 190, 218, expect.any(Number)]);
  });
  it('closes the gaps before anything leaves a crowded track', () => {
    const hs = Array(10).fill(20), strips = hs.map((_, i) => [i * 21, i * 21 + 21]);
    for (let f = 0; f < 10; f++) check(placeFitted(strips.map(s => s[0] + 10.5), hs, 210, f, { top: strips[f][0], bottom: strips[f][1] }), hs, 210, f);
  });
});
