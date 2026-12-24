const SMALL = /\b(Of|The|And|In|To|For|A|At|On|Or)\b(?!$)/g;

/** A book title in title case, as a reader would write it: “Great Litany and Supplication”,
 *  “Thanksgiving for the Birth or Adoption of a Child”. The data keeps titles in the lower case the
 *  book sets in small capitals. */
export function titleCase(s: string): string {
  return s
    .replace(/(^|\s)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())
    .replace(SMALL, w => w.toLowerCase())
    .replace(/^./, c => c.toUpperCase());
}
