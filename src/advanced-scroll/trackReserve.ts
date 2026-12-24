/** The room the Whole Book's scroll bar keeps clear at the top of the screen.
 *
 *  The header grows and shrinks with the section title (one line to four, depending on the screen's
 *  width and the text size). The bar must not follow it: it reserves the height of the tallest header
 *  that can appear, once, and holds that space. The worst case is measured for the current width and
 *  text size by laying each section title into an off-screen copy of the real header. Nothing here
 *  runs on scroll. It is measured before the first paint, again only when the width, the text size
 *  or the fonts change. */

/** No air is kept between the tallest header and the bar. The bar starts on the next pixel under that
 *  header and runs to the bottom of the screen, so the title never covers it. */
export const TRACK_GAP = 0;

export interface TrackReserve {
  /** the tallest header's height in px (to a whole pixel, rounded up) */
  header: number;
  /** where the bar starts: the pixel under the tallest header */
  top: number;
  /** the section whose title makes the tallest header, or null when no header is measured */
  worstId: string | null;
}

/** The tallest of the measured headers. Ties go to the first one listed, so the answer is stable. */
export function worstHeader(heights: Record<string, number>): { id: string | null; height: number } {
  let id: string | null = null, height = 0;
  for (const k of Object.keys(heights)) {
    const h = heights[k];
    if (Number.isFinite(h) && h > height) { id = k; height = h; }
  }
  return { id, height };
}

/** The bar's top for a header of this height. Rounded up onto the next pixel, so the title stays in the
 *  header and the bar uses every pixel under it. */
export function reserveTop(headerHeight: number): number {
  return Math.ceil(Math.max(0, headerHeight)) + TRACK_GAP;
}

/** Lays every title into a hidden copy of `header` (same CSS, same width) and reads the tallest. The
 *  copy is removed before this returns, so nothing of it is ever painted. */
export function measureReserve(header: HTMLElement, titles: Record<string, string>): TrackReserve {
  const host = header.parentElement;
  const slot = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-book-part]');
  const own = header.getBoundingClientRect().height;
  // A header marked data-fixed-height is one line whatever its title: there is nothing to try.
  if (!host || !slot(header) || header.hasAttribute('data-fixed-height')) return { header: Math.ceil(own), top: reserveTop(own), worstId: null };
  const copy = header.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  copy.querySelectorAll('a, button').forEach(n => n.setAttribute('tabindex', '-1'));
  const width = header.getBoundingClientRect().width;
  Object.assign(copy.style, { position: 'absolute', top: '-100000px', left: '0', width: width + 'px', visibility: 'hidden', pointerEvents: 'none', zIndex: '-1' });
  host.appendChild(copy);
  try {
    const part = slot(copy)!;
    const heights: Record<string, number> = {};
    for (const id of Object.keys(titles)) {
      part.textContent = titles[id];
      heights[id] = copy.getBoundingClientRect().height;
    }
    const w = worstHeader(heights);
    // The header on screen is one of these; if it somehow is taller, it counts.
    const h = Math.max(w.height, own);
    return { header: Math.ceil(h), top: reserveTop(h), worstId: w.height >= own ? w.id : null };
  } finally {
    copy.remove();
  }
}
