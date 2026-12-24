import { describe, expect, it } from 'vitest';
import { tidyOutline } from '../src/engine/bookOutline';
import { followSmooth } from '../src/engine/glide';
import { buildRibbon, layoutRibbon, NAME_GAP, ribbonFocus, ribbonHere, ribbonOrdinal, visibleRange } from '../src/engine/pageLoupe';
import { buildRail, partAt, spreadLabels, thumbClearance } from '../src/engine/pageRail';
import { fractionAtOffset, indexAtPos, posAtFraction, thumbOffset, thumbTopForPointer } from '../src/engine/pageScrub';
import type { SubsectionEntry } from '../src/engine/schema';
import { GATE, gateStep, newGate, type GateState } from '../src/engine/scrollGate';
import { BRIDGE_COST, frameBudget, prefetchPlan, reachPlan, slicesWithin } from '../src/engine/sectionReach';
import { makeStreamQueue } from '../src/engine/streamQueue';
import { reserveTop, worstHeader } from '../src/engine/trackReserve';

const entry = (label: string, pos: number, level: 0 | 1 | 2 | 3 = 2): SubsectionEntry => ({ id: 's1', label, pageIndex: Math.floor(pos), pageLabel: String(Math.floor(pos) + 1), ratio: pos / 100, level });

describe('pageScrub', () => {
  it('maps the thumb and back', () => {
    expect(thumbOffset(0.5, 656, 56)).toBe(300);
    expect(fractionAtOffset(300, 656, 56)).toBe(0.5);
    expect(thumbTopForPointer(340, 20, 20, 656, 56)).toBe(300);
    expect(posAtFraction(1, 4213)).toBeLessThan(4213);
  });
  it('finds the section at a place', () => {
    expect(indexAtPos([0, 2, 2.5, 9], 2.6)).toBe(2);
    expect(indexAtPos([0, 2, 2.5, 9], -1)).toBe(0);
    expect(indexAtPos([0, 2, 2.5, 9], 50)).toBe(3);
  });
});

describe('pageLoupe', () => {
  const marks = buildRibbon([entry('A', 0, 1), entry('B', 3), entry('C', 3.5, 3), entry('D', 50)], 100).marks;
  it('never lets two names touch', () => {
    const lay = layoutRibbon(marks, [38, 38, 38, 38]);
    for (let i = 1; i < 4; i++) expect(lay.tops[i]).toBeGreaterThanOrEqual(lay.tops[i - 1] + 38 + NAME_GAP);
  });
  it('slides continuously and inverts', () => {
    const a = ribbonFocus(marks, 1), b = ribbonFocus(marks, 2);
    expect(b).toBeGreaterThan(a);
    expect(ribbonOrdinal(marks, a, 0, 0)).toBeCloseTo(1, 3);
    expect(ribbonHere(marks, 3.2)).toBe(1);
  });
  it('draws only what is near', () => {
    expect(visibleRange([0, 20, 40, 60, 80], 45, 65)).toEqual([2, 4]);
  });
});

describe('pageRail', () => {
  const parts = buildRail([{ group: 'I', scrollRatio: 0 }, { group: 'I', scrollRatio: 0.2 }, { group: 'II', scrollRatio: 0.6 }]);
  it('makes a band per division', () => {
    expect(parts.map(p => [p.name, p.top, +p.height.toFixed(2)])).toEqual([['I', 0, 0.6], ['II', 0.6, 0.4]]);
    expect(partAt(parts, 0.7)).toBe(1);
  });
  it('spreads names and steps them aside', () => {
    const tops = spreadLabels([10, 12], [20, 20], 100, 4);
    expect(tops[1] - tops[0]).toBeGreaterThanOrEqual(24);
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
  it('glides to rest', () => {
    const s = { mid: 0, out: 0 };
    for (let i = 0; i < 40; i++) followSmooth(s, 100, 16);
    expect(s.out).toBe(100);
  });
});

describe('scrollGate', () => {
  const run = (px: number, frames: number) => {
    let state: GateState | null = newGate(), fast = false;
    for (let i = 0; i < frames; i++) { const r = gateStep(state, { t: i * 16, y: i * px, vh: 800 }, GATE); state = r.state; fast ||= r.fast; }
    return fast;
  };
  it('opens for a fast scroll, not for reading', () => {
    expect(run(60, 40)).toBe(true);
    expect(run(5, 40)).toBe(false);
  });
});
