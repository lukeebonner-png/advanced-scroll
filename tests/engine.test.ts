import { describe, expect, it } from 'vitest';
import { tidyOutline } from '../src/engine/bookOutline';
import { followSmooth } from '../src/advanced-scroll/glide';
import { buildRibbon, layoutRibbon, NAME_GAP, ribbonFocus, ribbonHere, ribbonOrdinal } from '../src/advanced-scroll/pageLoupe';
import { buildRail, partAt, placeTitles, spreadLabels, thumbClearance } from '../src/advanced-scroll/pageRail';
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
