/** Where the reader is, in pages. A tiny feed, so the bar and magnifier follow the scroll
 *  without re-rendering React on every frame. */
export interface Place { pos: number; set(pos: number): void; on(f: (pos: number) => void): () => void }

export function makePlace(): Place {
  const listeners = new Set<(pos: number) => void>();
  const place: Place = {
    pos: 0,
    set(pos) { place.pos = pos; listeners.forEach(f => f(pos)); },
    on(f) { listeners.add(f); f(place.pos); return () => { listeners.delete(f); }; },
  };
  return place;
}
