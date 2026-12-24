/** The grabbable scroll bar: a thumb's place on the bar and a place in the document. Places are
 *  measured in pages (0 to pageCount), so the bar spans every page evenly whatever is loaded.
 *  Pure helpers; the dragging lives in ui/ScrollBarFuzzBox. */

export function thumbOffset(f: number, trackPx: number, thumbPx: number): number {
  return Math.min(1, Math.max(0, f)) * Math.max(0, trackPx - thumbPx);
}

/** The fraction a thumb whose top edge is `offsetPx` down a track stands for (inverse of thumbOffset). */
export function fractionAtOffset(offsetPx: number, trackPx: number, thumbPx: number): number {
  const room = trackPx - thumbPx;
  return room > 0 ? Math.min(1, Math.max(0, offsetPx / room)) : 0;
}

/** The thumb's top, in px down the track, that keeps the pointer on the point `grab` px below that
 *  top. When the track itself shifts, a stationary pointer needs a new top, or the thumb walks off. */
export function thumbTopForPointer(pointerY: number, trackTop: number, grab: number, trackPx: number, thumbPx: number): number {
  return thumbOffset(fractionAtOffset(pointerY - trackTop - grab, trackPx, thumbPx), trackPx, thumbPx);
}

/** The place under a thumb `f` of the way down, held just inside the last page. */
export function posAtFraction(f: number, pageCount: number): number {
  const x = Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0));
  return Math.min(pageCount - 0.001, x * pageCount);
}

export function fractionOfPos(pos: number, pageCount: number): number {
  return pageCount > 0 ? Math.min(1, Math.max(0, pos / pageCount)) : 0;
}

/** The last section starting at or before `pos` (binary search over ascending starts). */
export function indexAtPos(starts: readonly number[], pos: number): number {
  let lo = 0, hi = starts.length - 1, at = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= pos) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}
