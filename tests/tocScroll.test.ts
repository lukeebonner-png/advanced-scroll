import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SubsectionEntry } from '../src/engine/schema';
import { buildTocScroll, groupToc, TOC_ADVANCED_SCROLL_MIN_VIEWPORTS, tocHeadings, tocNeedsAdvancedScroll } from '../src/lib/tocScroll';

const index = (id: string) => JSON.parse(readFileSync(resolve('public/previews', id, 'subsection-index.json'), 'utf8')) as SubsectionEntry[];

describe('the contents advanced-scroll threshold', () => {
  it('is ten screen lengths, strictly longer', () => {
    expect(TOC_ADVANCED_SCROLL_MIN_VIEWPORTS).toBe(10);
  });
  it('stays plain below and at the threshold, and turns on above it', () => {
    const view = 783;
    expect(tocNeedsAdvancedScroll(view * 10 - 1, view)).toBe(false);
    expect(tocNeedsAdvancedScroll(view * 10, view)).toBe(false);
    expect(tocNeedsAdvancedScroll(view * 10 + 1, view)).toBe(true);
    expect(tocNeedsAdvancedScroll(0, 0)).toBe(false);
  });
  it('is tunable', () => {
    expect(tocNeedsAdvancedScroll(783 * 6, 783, 5)).toBe(true);
    expect(tocNeedsAdvancedScroll(783 * 6, 783, 6)).toBe(false);
  });
  it('turns on for Title 26 Subtitle A and stays off for the Federalist Papers (measured on a 390x844 phone)', () => {
    // Plain drawer as rendered before the switch: list scrollHeight / clientHeight.
    expect(tocNeedsAdvancedScroll(29519, 783)).toBe(true); // Subtitle A, 37.7 screens (more once all 1,041 rows show)
    expect(tocNeedsAdvancedScroll(5753, 783)).toBe(false); // Federalist Papers, 7.3 screens
  });
});

describe('grouping a contents list for the magnifier', () => {
  it('groups Title 26 Subtitle A by its parts and subparts, under their chapters', () => {
    const m = buildTocScroll(tocHeadings(index('usc-title-26-subtitle-a')));
    expect(m.flat).toBe(false);
    expect(m.rows.length).toBe(1041);
    expect(m.groups.length).toBeGreaterThan(20);
    expect(m.groups.length).toBeLessThan(m.rows.length / 2);
    // every row once, in order, each its own virtual page
    expect(m.rows.map(r => r.page)).toEqual(m.rows.map((_, i) => i + 1));
    expect(m.scrub.length).toBe(m.groups.length);
    expect(Number(m.scrub[0].start)).toBe(1);
    expect(Number(m.scrub[m.scrub.length - 1].end)).toBe(1041);
    for (let i = 1; i < m.scrub.length; i++) expect(Number(m.scrub[i].start)).toBe(Number(m.scrub[i - 1].end) + 1);
    const parts = new Set(m.scrub.map(s => s.part));
    expect([...parts].some(p => /^CHAPTER 1\b/.test(p ?? ''))).toBe(true);
    expect(parts.size).toBeGreaterThanOrEqual(6);
    // the magnifier lists the sections inside a group
    const withOutline = Object.values(m.outline).filter(o => o.length > 0);
    expect(withOutline.length).toBeGreaterThan(0);
  });
  it('groups the Bible by its books', () => {
    const { groups, flat } = groupToc(tocHeadings(index('kjv')));
    expect(flat).toBe(false);
    expect(groups.some(g => g.label === 'Genesis')).toBe(true);
    expect(groups.length).toBeLessThan(120);
  });
  it('groups Title 26 by its subtitles', () => {
    const m = buildTocScroll(tocHeadings(index('usc-title-26')));
    expect(m.flat).toBe(false);
    expect(new Set(m.scrub.map(s => s.part)).size).toBeGreaterThanOrEqual(10);
  });
  it('falls back to even runs for a flat list such as the Federalist Papers', () => {
    const list = tocHeadings(index('federalist'));
    const { groups, flat } = groupToc(list);
    expect(flat).toBe(true);
    expect(groups.length).toBe(Math.ceil(list.length / 10));
    expect(groups.flatMap(g => g.rows).length).toBe(list.length);
  });
  it('handles an empty list', () => {
    const m = buildTocScroll([]);
    expect(m.groups).toEqual([]);
    expect(m.scrub).toEqual([]);
  });
});
