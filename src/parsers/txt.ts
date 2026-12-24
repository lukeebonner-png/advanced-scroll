/** Plain text: paragraphs from blank lines, headings found mechanically, pages of about 350 words.
 *  A stretch with no heading is labelled by the opening sentence of its longest paragraph. */
import { WORDS_PER_PAGE, type RawDocument, type RawSection } from '../engine/assemble';
import type { Block, Level } from '../engine/schema';
import { countWords, headingLevel } from '../engine/text';

/** Blank-line blocks, hard wraps joined; a lone heading-like first line stands on its own. */
function paragraphs(text: string): string[] {
  const out: string[] = [];
  for (const block of text.replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').split(/\n\s*\n/)) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // a file with one paragraph per line: long lines that end a sentence are their own paragraphs
    let run: string[] = [];
    const flush = () => { if (run.length) out.push(run.join(' ')); run = []; };
    lines.forEach((line, i) => {
      const lvl = headingLevel(line);
      const alone = i === 0 && lines.length > 1 && lvl !== null && lvl <= 1;
      if (alone) { out.push(line); return; }
      run.push(line);
      if (line.length > 160 && /[.!?]["'”’]?$/.test(line)) flush();
    });
    flush();
  }
  return out;
}

export function parseText(text: string, title: string, wordsPerPage = WORDS_PER_PAGE): RawDocument {
  const sections: RawSection[] = [];
  let cur: RawSection = { blocks: [] }, words = 0, level: Level = 2;
  const push = () => { if (cur.blocks.length || cur.heading) sections.push(cur); };
  for (const p of paragraphs(text)) {
    const h = headingLevel(p);
    if (h !== null) {
      push();
      level = h;
      cur = { heading: p, level: h, blocks: [] };
      words = 0;
      continue;
    }
    if (words >= wordsPerPage) {
      push();
      cur = { level, blocks: [] };
      words = 0;
    }
    cur.blocks.push({ k: 'p', x: p } as Block);
    words += countWords(p);
  }
  push();
  return { title, source: 'Plain text file', sections };
}
