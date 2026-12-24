/** Deterministic text heuristics. No models, no network: the same input gives the same output.
 *  scripts/parse_docs.py mirrors these rules. */

export function countWords(s: string): number {
  let n = 0, inWord = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const space = c === 32 || (c >= 9 && c <= 13) || c === 160;
    if (!space && !inWord) n++;
    inWord = !space;
  }
  return n;
}

const ABBREVIATION = /(?:^|[\s(])(?:[A-Za-z]|Mr|Mrs|Ms|Dr|St|No|Nos|Sec|Art|Ch|vs|etc|U\.S|e\.g|i\.e|Inc|Co|Pub|Stat|Rev|Gen|Hon|Jr|Sr)\.$/;

export function openingSentence(paragraph: string): string {
  const s = paragraph.replace(/\s+/g, ' ').trim();
  const end = /[.!?]["'”’)\]]*(?=\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = end.exec(s))) {
    const head = s.slice(0, m.index + 1);
    if (head.length >= 12 && !ABBREVIATION.test(head)) return s.slice(0, m.index + m[0].length);
  }
  return s;
}

/** Cut at a word boundary and mark the cut with an ellipsis. An excerpt always ends in one. */
export function truncate(s: string, max = 80): string {
  let t = s.replace(/\s+/g, ' ').trim();
  if (t.length > max) {
    const cut = t.slice(0, max + 1);
    const at = cut.lastIndexOf(' ');
    t = cut.slice(0, at > max * 0.5 ? at : max);
  }
  return t.replace(/[\s.,;:!?—–-]+$/, '') + '…';
}

/** The magnifier's label for a stretch with no heading of its own: the opening sentence of its
 *  longest paragraph, truncated with an ellipsis. */
export function excerptLabel(paragraphs: readonly string[], max = 80): string {
  let longest = '';
  for (const p of paragraphs) if (p.length > longest.length) longest = p;
  longest = longest.replace(/[¶[\]]/g, '').trim();
  return longest ? truncate(openingSentence(longest), max) : '';
}

/** Whether a standalone line of plain text reads as a heading. Mechanical: numbered divisions,
 *  ALL-CAPS lines, and short title-like lines without closing punctuation. */
export function headingLevel(line: string): 0 | 1 | 2 | 3 | null {
  const s = line.trim();
  if (!s || s.length > 90) return null;
  if (/^(book|part|title|volume)\s+([\dIVXLC]+|one|two|three|four|five)\b/i.test(s) && !/[,;]$/.test(s)) return 0;
  if (/^(chapter|article|appendix|essay|act)\s+([\dIVXLC]+|one|two|three|four|five)\b/i.test(s) && !/[,;]$/.test(s)) return 1;
  if (/^(section|sec\.|§)\s*\d/i.test(s) && !/[,;]$/.test(s)) return 2;
  const numbered = /^(\d+(?:\.\d+)*|[IVXLC]+)[.)]?\s+[A-Z“"]/.exec(s);
  if (numbered && !/[.,;:]$/.test(s) && s.length <= 70) return numbered[1].includes('.') ? 3 : 2;
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase() && !/[,;]$/.test(s)) return 1;
  const words = s.split(/\s+/);
  if (s.length <= 60 && words.length <= 8 && /^[A-Z]/.test(s) && !/[.,;:!?'"”)\]]$/.test(s) && !/\d{4}/.test(s)) {
    const big = words.filter(w => w.length > 3);
    if (big.every(w => /^[A-Z“"(]/.test(w))) return 2;
  }
  return null;
}
