/** Word: read straight from the OOXML. Heading styles, outline levels and Title give the structure;
 *  a document that styles its headings by hand is read from their bold and larger type. Running
 *  headers and footers are separate parts and are never read. */
import JSZip from 'jszip';
import type { RawDocument } from '../engine/assemble';
import { dominantFont, tally, type FontTally } from '../lib/fontNames';
import { BOLD, BREAK, ITALIC, Rich, SMALL_CAPS, promoteHandMade, structured, toSections, type Item } from './structure';

const children = (el: Element | null | undefined, name: string) => Array.from(el?.children ?? []).filter(c => c.localName === name);
const child = (el: Element | null | undefined, name: string): Element | undefined => children(el, name)[0];
const attr = (el: Element | undefined, name = 'val') => el?.getAttribute(`w:${name}`) ?? undefined;
const on = (el: Element | undefined) => (el ? !['0', 'false', 'none', 'off'].includes(attr(el) ?? '1') : undefined);
const WRAPPERS = ['sdt', 'sdtContent', 'ins', 'customXml', 'smartTag'];

interface Run { b?: boolean; i?: boolean; sc?: boolean; caps?: boolean; size?: number; hidden?: boolean; font?: string }
interface Para { outline?: number; numId?: string; level?: number }
interface Style extends Run, Para { name: string; basedOn?: string }

/** A family name, or "theme:major" / "theme:minor" to be looked up in the theme. */
function fontRef(rFonts: Element | undefined): string | undefined {
  const theme = attr(rFonts, 'asciiTheme') ?? attr(rFonts, 'hAnsiTheme');
  if (theme) return theme.startsWith('major') ? 'theme:major' : 'theme:minor';
  return attr(rFonts, 'ascii') ?? attr(rFonts, 'hAnsi');
}

function runProps(rPr: Element | undefined): Run {
  const all: Run = {
    b: on(child(rPr, 'b')), i: on(child(rPr, 'i')), sc: on(child(rPr, 'smallCaps')), caps: on(child(rPr, 'caps')),
    hidden: on(child(rPr, 'vanish')), size: Number(attr(child(rPr, 'sz'))) || undefined,
    font: fontRef(child(rPr, 'rFonts')),
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
}

function paraProps(pPr: Element | undefined): Para {
  const num = child(pPr, 'numPr');
  const outline = attr(child(pPr, 'outlineLvl')), numId = attr(child(num, 'numId')), level = attr(child(num, 'ilvl'));
  return { ...(outline !== undefined ? { outline: Number(outline) } : {}), ...(numId !== undefined ? { numId } : {}), ...(level !== undefined ? { level: Number(level) } : {}) };
}

export async function parseDocx(data: ArrayBuffer, fallbackTitle: string): Promise<RawDocument> {
  const zip = await JSZip.loadAsync(data).catch(() => { throw new Error('This .docx could not be opened; it is not a readable Word file.'); });
  const part = async (path: string) => {
    const text = await zip.file(path)?.async('string');
    return text ? new DOMParser().parseFromString(text, 'application/xml').documentElement : undefined;
  };
  const body = child(await part('word/document.xml'), 'body');
  if (!body) throw new Error('This .docx has no readable document inside it.');

  const styles = new Map<string, Style>();
  const stylesXml = await part('word/styles.xml');
  const defaults = runProps(child(child(child(stylesXml, 'docDefaults'), 'rPrDefault'), 'rPr'));
  let normal = '';
  for (const st of children(stylesXml, 'style')) {
    const id = attr(st, 'styleId') ?? '';
    if (attr(st, 'type') === 'paragraph' && ['1', 'true'].includes(attr(st, 'default') ?? '')) normal = id;
    styles.set(id, { name: attr(child(st, 'name')) ?? id, basedOn: attr(child(st, 'basedOn')), ...runProps(child(st, 'rPr')), ...paraProps(child(st, 'pPr')) });
  }
  /** A style with what it inherits. */
  const resolve = (id: string | undefined): Partial<Style> => {
    const chain: Style[] = [];
    for (let s = id; s && styles.has(s) && chain.length < 12; s = styles.get(s)!.basedOn) chain.push(styles.get(s)!);
    return Object.assign({}, ...chain.reverse()) as Partial<Style>;
  };

  // list markers: bullet or number, per list and depth
  const numbering = await part('word/numbering.xml');
  const abstracts = new Map(children(numbering, 'abstractNum').map(a => [attr(a, 'abstractNumId'), a]));
  const lists = new Map(children(numbering, 'num').map(n => [attr(n, 'numId'), abstracts.get(attr(child(n, 'abstractNumId')))]));
  const counters = new Map<string, number[]>();
  const marker = (numId: string, depth: number): string => {
    const level = children(lists.get(numId), 'lvl').find(l => Number(attr(l, 'ilvl')) === depth);
    const format = attr(child(level, 'numFmt')) ?? 'bullet';
    if (format === 'bullet' || format === 'none') return '•';
    const count = counters.get(numId) ?? [];
    counters.set(numId, count);
    count.length = depth + 1;
    const n = (count[depth] = count[depth] === undefined ? Number(attr(child(level, 'start'))) || 1 : count[depth] + 1);
    const upper = format.startsWith('upper');
    if (/letter/i.test(format)) return `${String.fromCharCode((upper ? 65 : 97) + ((n - 1) % 26))}.`;
    if (/roman/i.test(format)) {
      let left = n, out = '';
      for (const [v, r] of [[50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const) while (left >= v) { out += r; left -= v; }
      return `${upper ? out.toUpperCase() : out}.`;
    }
    return `${n}.`;
  };

  const notes = async (path: string, tag: string) => {
    const map = new Map<string, string>();
    for (const n of children(await part(path), tag)) {
      if (attr(n, 'type')) continue; // separators
      map.set(attr(n, 'id') ?? '', Array.from(n.getElementsByTagName('w:p'), p => Array.from(p.getElementsByTagName('w:t'), t => t.textContent ?? '').join('')).join(' ').trim());
    }
    return map;
  };
  const footnotes = await notes('word/footnotes.xml', 'footnote'), endnotes = await notes('word/endnotes.xml', 'endnote');

  const theme = await part('word/theme/theme1.xml');
  const themeFont = (which: string) => theme?.getElementsByTagName(`a:${which}Font`)[0]?.getElementsByTagName('a:latin')[0]?.getAttribute('typeface') || undefined;
  const themed: Record<string, string | undefined> = { 'theme:major': themeFont('major'), 'theme:minor': themeFont('minor') };
  const families: FontTally = new Map();

  const items: Item[] = [];
  const weights = new Map<number, number>();
  let noteCount = 0;
  let titleText = '';

  const paragraph = (p: Element) => {
    const pPr = child(p, 'pPr');
    const style = resolve(attr(child(pPr, 'pStyle')) ?? normal);
    const props = { ...style, ...paraProps(pPr) };
    // a contents table repeats the headings: its lines are printed, but are not places of their own
    const contents = /^toc\b/i.test(style.name ?? '');
    const rich = new Rich();
    const pending: string[] = [];
    let chars = 0, boldChars = 0, sizeSum = 0;
    const set: FontTally = new Map();
    const run = (r: Element) => {
      const rPr = child(r, 'rPr');
      const look: Run = { ...defaults, ...style, ...resolve(attr(child(rPr, 'rStyle'))), ...runProps(rPr) };
      if (look.hidden) return;
      const bits = (look.b ? BOLD : 0) | (look.i ? ITALIC : 0) | (look.sc ? SMALL_CAPS : 0);
      const push = (text: string) => {
        const shown = look.caps ? text.toUpperCase() : text;
        const n = shown.replace(/\s+/g, '').length;
        chars += n; sizeSum += n * (look.size ?? 20); if (look.b) boldChars += n;
        tally(set, look.font?.startsWith('theme:') ? themed[look.font] : look.font, shown);
        rich.push(shown, bits);
      };
      for (const c of Array.from(r.children)) {
        const tag = c.localName;
        if (tag === 't') push(c.textContent ?? '');
        else if (tag === 'tab' || tag === 'ptab') rich.push(' ');
        else if (tag === 'cr' || (tag === 'br' && (attr(c, 'type') ?? 'textWrapping') === 'textWrapping')) rich.push(BREAK);
        else if (tag === 'noBreakHyphen') push('-');
        else if (tag === 'footnoteReference' || tag === 'endnoteReference') {
          const text = (tag === 'footnoteReference' ? footnotes : endnotes).get(attr(c, 'id') ?? '');
          if (text) { pending.push(`[${++noteCount}] ${text}`); rich.push(`[${noteCount}]`); }
        } else if (tag === 'AlternateContent' || tag === 'drawing' || tag === 'pict') boxes(c);
      }
    };
    const inside = (el: Element) => {
      for (const c of Array.from(el.children)) {
        const tag = c.localName;
        if (tag === 'r') run(c);
        else if (tag !== 'pPr' && tag !== 'del' && tag !== 'moveFrom') inside(c);
      }
    };
    /** Text boxes are written twice, once as a fallback; read one. */
    const boxes = (el: Element) => {
      const scope = el.localName === 'AlternateContent' ? child(el, 'Choice') ?? child(el, 'Fallback') : el;
      for (const t of Array.from(scope?.getElementsByTagName('w:txbxContent') ?? [])) for (const q of children(t, 'p')) paragraph(q);
    };
    inside(p);

    const { x, s } = rich.take();
    if (x && contents) {
      items.push({ k: 'p', x, ...(s ? { s } : {}), f: 1 });
    } else if (x) {
      const name = (style.name ?? '').toLowerCase();
      const heading = /^heading\s*([1-9])/.exec(name)?.[1];
      // outline level 9 means body text
      const outline = props.outline !== undefined && props.outline < 9 ? props.outline + 1 : undefined;
      const depth = heading ? Number(heading) : outline;
      const size = chars ? sizeSum / chars : 20;
      // body text decides the font; headings and the title are often set apart
      if (!depth && name !== 'title' && name !== 'subtitle') for (const [f, n] of set) families.set(f, (families.get(f) ?? 0) + n);
      weights.set(Math.round(size), (weights.get(Math.round(size)) ?? 0) + chars);
      if (name === 'title' && !titleText) { titleText = x; items.push({ k: 'p', x, h: 1 }); }
      else if (depth) items.push({ k: 'p', x, h: depth });
      else if (name === 'subtitle') items.push({ k: 'h', x });
      else if (props.numId && props.numId !== '0') {
        const level = props.level ?? 0, mark = `${marker(props.numId, level)} `;
        items.push({ k: 'li', x: mark + x, ...(s ? { s: s.map(([a, b, v]) => [a + mark.length, b + mark.length, v] as [number, number, number]) } : {}), ...(level ? { i: Math.min(3, level) } : {}) });
      } else items.push({ k: 'p', x, ...(s ? { s } : {}), ...(name.includes('quote') ? { i: 1 } : {}), look: { size, bold: chars > 0 && boldChars === chars } });
    }
    for (const note of pending) items.push({ k: 'note', x: note });
  };

  /** Rows and cells, also when wrapped in content controls or tracked insertions. */
  const within = (el: Element, name: string): Element[] => Array.from(el.children).flatMap(c => (c.localName === name ? [c] : WRAPPERS.includes(c.localName) ? within(c, name) : []));
  const table = (tbl: Element) => {
    for (const tr of within(tbl, 'tr')) {
      const rich = new Rich();
      let n = 0;
      for (const tc of within(tr, 'tc')) {
        const at = items.length;
        blocks(tc);
        const cell = items.splice(at);
        if (!cell.length) continue;
        if (n++) rich.push(' · ');
        cell.forEach((c, k) => {
          if (k) rich.push(' ');
          let from = 0;
          for (const [a, b, v] of c.s ?? []) { rich.push(c.x.slice(from, a)); rich.push(c.x.slice(a, b), v); from = b; }
          rich.push(c.x.slice(from));
        });
      }
      const { x, s } = rich.take();
      if (x) items.push({ k: 'row', x, ...(s ? { s } : {}) });
    }
  };
  const blocks = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (c.localName === 'p') paragraph(c);
      else if (c.localName === 'tbl') table(c);
      else if (WRAPPERS.includes(c.localName)) blocks(c);
    }
  };
  blocks(body);

  const fontFamily = dominantFont(families);
  const usual = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] || 20;
  const promoted = promoteHandMade(items.map(it => (it.look ? { ...it, look: { ...it.look, size: it.look.size / usual } } : it)));
  const sections = toSections(promoted);
  const given = child(await part('docProps/core.xml'), 'title')?.textContent?.trim();
  const tops = promoted.filter(i => i.h === 1);
  const title = titleText || given || (tops.length === 1 ? tops[0].x : fallbackTitle);
  return { title: title.replace(/\s+/g, ' '), source: 'Word document', sections, ...structured(sections), ...(fontFamily ? { fontFamily } : {}) };
}
