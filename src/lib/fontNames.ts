/** The font a source file asks for, as a name kept in the manifest (`fontFamily`) and, at reading time,
 *  a CSS font stack made from it. Only names are used: fonts embedded in a file are never loaded, so a
 *  name shows in that typeface when this device has it, and otherwise in a near match or the generic. */

const GENERICS = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui'];

/** First match wins, read against the name in lower case with no spaces or punctuation. */
const KNOWN: [RegExp, string][] = [
  [/courier|nimbusmono|liberationmono|cousine|texgyrecursor/, "'Courier New', Courier, 'Liberation Mono', monospace"],
  [/consolas|menlo|monaco|lucidaconsole|sansmono|sourcecode|^cmtt|^lmmono/, "Consolas, Menlo, 'DejaVu Sans Mono', monospace"],
  [/times|nimbusrom|liberationserif|tinos|texgyretermes/, "'Times New Roman', Times, 'Liberation Serif', serif"],
  [/^georgia/, 'Georgia, serif'],
  [/garamond/, "'EB Garamond', Garamond, serif"],
  [/palatino|bookantiqua|pagella|urwpalladio/, "'Palatino Linotype', Palatino, 'Book Antiqua', serif"],
  [/centuryschoolbook|newcentury|schola|^century(?!gothic)/, "'Century Schoolbook', Century, 'TeX Gyre Schola', serif"],
  [/^cambria/, 'Cambria, Caladea, serif'],
  [/bookman/, "'Bookman Old Style', Bookman, serif"],
  [/computermodern|latinmodern|^cm(r|bx|ti|sl|mi|csc)\d|^lmroman/, "'Latin Modern Roman', 'Computer Modern', serif"],
  [/helvetica|nimbussan|texgyreheros/, "Helvetica, Arial, 'Liberation Sans', sans-serif"],
  [/^arial|liberationsans|arimo/, "Arial, Helvetica, 'Liberation Sans', sans-serif"],
  [/^calibri|carlito/, 'Calibri, Carlito, sans-serif'],
  [/^verdana/, 'Verdana, sans-serif'],
  [/^tahoma/, 'Tahoma, sans-serif'],
  [/trebuchet/, "'Trebuchet MS', sans-serif"],
  [/^segoe/, "'Segoe UI', sans-serif"],
  [/centurygothic/, "'Century Gothic', sans-serif"],
];

/** A font's family name without a PDF subset prefix (ABCDEF+), quotes or weight and style suffixes. */
export function cleanFontName(name: string): string {
  let n = name.trim().replace(/^["']+|["']+$/g, '').replace(/^[A-Z]{6}\+/, '').trim();
  // "Arial,BoldItalic", "Helvetica-Oblique", "TimesNewRomanPSMT"; a spaced "Times New Roman" is a whole name
  n = n.replace(/,(Bold|Italic|Regular)+$/i, '');
  n = n.replace(/([-_](Regular|Roman|Book|Medium|Bold|Italic|Oblique|BoldItalic|BoldOblique)(PSMT|PS|MT)?|PSMT|PS|MT)+$/, '');
  return n.trim();
}

const keyOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

/** A CSS font-family value for a recorded name or comma list, or null when there is nothing usable.
 *  Anything from a file is checked here before it reaches a style: letters, digits, space, - _ . & only. */
export function fontStack(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null;
  const out: string[] = [];
  let generic = '';
  for (const part of value.split(',').slice(0, 8)) {
    const name = cleanFontName(part);
    if (!name || name.length > 80) continue;
    const low = name.toLowerCase();
    if (GENERICS.includes(low)) { generic ||= low; continue; }
    // CSS keywords, functions and pdf.js's internal ids are not families
    if (!/^[\p{L}\p{N} _.&-]+$/u.test(name) || /^(inherit|initial|unset|revert)$/.test(low) || /^g_d\d+_f\d+$/.test(name)) continue;
    const known = KNOWN.find(([re]) => re.test(keyOf(name)))?.[1];
    if (!known) { out.push(`'${name}'`); continue; }
    // a recognised family says enough; what follows it in the file is its own fallback
    for (const f of known.split(', ')) {
      if (GENERICS.includes(f)) generic = f;
      else out.push(f);
    }
    break;
  }
  if (!out.length) return generic || null;
  generic ||= /mono|code|typewriter/i.test(value) ? 'monospace' : /sans|gothic|grotesk/i.test(out.join(' ')) ? 'sans-serif' : 'serif';
  return [...new Set(out), generic].join(', ');
}

/** Characters counted against each font; '' stands for text that names none. */
export type FontTally = Map<string, number>;

export function tally(into: FontTally, font: string | undefined, text: string) {
  const n = text.replace(/\s+/g, '').length;
  if (n) into.set(font ?? '', (into.get(font ?? '') ?? 0) + n);
}

/** The font most of the text is in; undefined when most of it names none. */
export function dominantFont(t: FontTally): string | undefined {
  return [...t].sort((a, b) => b[1] - a[1])[0]?.[0] || undefined;
}

/** One pdf.js text run: the font's own name where pdf.js has it, then its generic family. */
export function pdfFontName(own: string | undefined, generic: string | undefined): string | undefined {
  const name = own ? cleanFontName(own).replace(/,/g, ' ') : '';
  return [/^g_d\d+_f\d+$/.test(name) ? '' : name, generic?.trim()].filter(Boolean).join(', ') || undefined;
}
