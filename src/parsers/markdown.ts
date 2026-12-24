/** Markdown: ATX and underlined headings, fenced and indented code, lists, block quotes and tables,
 *  with bold and italic kept. Front matter and comments are left out; a # inside code is code. */
import type { RawDocument } from '../engine/assemble';
import { BOLD, BREAK, ITALIC, Rich, structured, toSections, type Item, type Spans } from './structure';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–', hellip: '…', copy: '©' };

interface Token { text: string; delim?: string; open?: boolean; close?: boolean; tag?: number }

/** Emphasis, code, links and inline HTML reduced to text plus bold and italic stretches. */
export function styledInline(source: string): { x: string; s?: Spans } {
  const tokens: Token[] = [];
  let text = '';
  const plain = () => { if (text) tokens.push({ text }); text = ''; };
  // links and images first, outside code: keep their words
  const s = source.split(/(`+[\s\S]*?`+)/).map((part, i) => (i % 2 ? part : part
    .replace(/!\[([^\]]*)\](\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])/g, '$1')
    .replace(/\[((?:[^\[\]]|\[[^\]]*\])+)\](\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])/g, '$1')
    .replace(/<((?:https?|mailto):[^>\s]+)>/g, '$1'))).join('');
  const rule = /(\\[\\`*_{}\[\]()#+\-.!>|~<])|(`+)([\s\S]*?[^`])\2(?!`)|(<\/?[a-zA-Z][^<>]*>|<!--[\s\S]*?-->)|&(#x?[\da-fA-F]+|[a-zA-Z]+);|(\*{1,3}|_{1,3}|~~)/g;
  let at = 0;
  for (let m = rule.exec(s); m; m = rule.exec(s)) {
    text += s.slice(at, m.index);
    at = rule.lastIndex;
    const [, escaped, , code, html, entity, delim] = m;
    if (escaped) text += escaped[1];
    else if (code !== undefined) { plain(); tokens.push({ text: code.replace(/^ (.+) $/, '$1') }); }
    else if (html) {
      const tag = /^<(\/?)(b|strong|i|em)\b/i.exec(html);
      if (tag) { plain(); tokens.push({ text: '', tag: /^(b|strong)$/i.test(tag[2]) ? BOLD : ITALIC, close: !!tag[1], open: !tag[1] }); }
      else if (/^<br/i.test(html)) text += BREAK;
    } else if (entity) {
      const code = entity[0] === '#' ? parseInt(entity.replace(/^#x?/i, ''), /^#x/i.test(entity) ? 16 : 10) : 0;
      text += code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ENTITIES[entity] ?? m[0];
    } else {
      const before = s[m.index - 1] ?? ' ', after = s[at] ?? ' ';
      let open = !/\s/.test(after), close = !/\s/.test(before);
      // underscores inside a word are part of it
      if (delim[0] === '_') { open &&= !/[\p{L}\p{N}]/u.test(before); close &&= !/[\p{L}\p{N}]/u.test(after); }
      plain();
      tokens.push({ text: delim, delim, open, close });
    }
  }
  text += s.slice(at);
  plain();

  // pair the marks; unpaired ones stay as typed
  const styles = tokens.map(() => 0);
  const stack: number[] = [];
  tokens.forEach((t, i) => {
    if (!t.delim && !t.tag) return;
    if (t.close) {
      for (let k = stack.length - 1; k >= 0; k--) {
        const o = tokens[stack[k]];
        if (o.delim !== t.delim || o.tag !== t.tag) continue;
        const style = t.tag ?? (t.delim === '~~' ? 0 : t.delim!.length === 1 ? ITALIC : t.delim!.length === 2 ? BOLD : BOLD | ITALIC);
        for (let j = stack[k] + 1; j < i; j++) styles[j] |= style;
        o.text = t.text = '';
        stack.length = k;
        return;
      }
    }
    if (t.open) stack.push(i);
  });
  const rich = new Rich();
  tokens.forEach((t, i) => rich.push(t.text, styles[i]));
  return rich.take();
}

export const inline = (s: string) => styledInline(s).x;

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+(.*))?$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const QUOTE = /^ {0,3}(>[ \t]?)+/;

const HUGO_HEADINGS: Record<string, string> = { whatsnext: 'What’s next', prerequisites: 'Before you begin', objectives: 'Objectives', cleanup: 'Clean up' };

/** Site-generator tags ("{{< note >}}") are not text. Fenced code is left exactly as written. */
function shortcodes(lines: string[]): string[] {
  let fence = '';
  return lines.map(line => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) { if (!fence) fence = mark; else if (mark.startsWith(fence)) fence = ''; return line; }
    if (fence) return line;
    return line
      .replace(/\{\{[<%]\s*heading\s+"([^"]+)"\s*[%>]\}\}/g, (_, name: string) => HUGO_HEADINGS[name] ?? name)
      .replace(/\{\{<[^{}]*>\}\}|\{\{%[^{}]*%\}\}/g, '');
  });
}

export function parseMarkdown(md: string, fallbackTitle: string): RawDocument {
  let source = md.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let title = '';
  const front = /^---[ \t]*\n([\s\S]*?)\n(---|\.\.\.)[ \t]*(\n|$)/.exec(source);
  if (front && /^[\w-]+\s*:/m.test(front[1])) {
    title = /^title\s*:\s*(["']?)(.+?)\1\s*$/m.exec(front[1])?.[2] ?? '';
    source = source.slice(front[0].length);
  }

  const lines = shortcodes(source.split('\n'));
  const items: Item[] = [];
  let para: string[] = [], quote = 0, item: { marker: string; depth: number } | null = null;
  const listIndents: number[] = [];
  const emit = (k: Item['k'], raw: string, indent = 0, prefix = '') => {
    const { x, s } = styledInline(raw);
    if (!x) return;
    const shift = prefix.length;
    items.push({ k, x: prefix + x, ...(s ? { s: s.map(([a, b, v]) => [a + shift, b + shift, v] as [number, number, number]) } : {}), ...(indent ? { i: Math.min(3, indent) } : {}) });
  };
  const flush = () => {
    // two trailing spaces or a backslash keep the line break
    const raw = para.map((l, i) => (i === para.length - 1 ? l.trim() : /( {2,}|\\)$/.test(l) ? l.trim().replace(/\\$/, '') + BREAK : `${l.trim()} `)).join('');
    if (item) emit('li', raw, item.depth, `${item.marker} `);
    else emit('p', raw, quote);
    para = [];
    item = null;
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const q = QUOTE.exec(line);
    const depth = q ? q[0].split('>').length - 1 : 0;
    if (q) line = line.slice(q[0].length);
    if (q && depth !== quote) { flush(); quote = depth; }
    else if (!q && quote && !line.trim()) { flush(); quote = 0; continue; }

    const fence = FENCE.exec(line);
    if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
      flush();
      const close = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`);
      for (i++; i < lines.length; i++) {
        const inside = q ? lines[i].replace(QUOTE, '') : lines[i];
        if (close.test(inside)) break;
        items.push({ k: 'pre', x: inside });
      }
      continue;
    }
    if (/^\s*<!--/.test(line)) {
      flush();
      while (i < lines.length && !lines[i].includes('-->')) i++;
      line = (lines[i] ?? '').replace(/^.*?-->/, '');
    }
    if (!line.trim()) { flush(); continue; }

    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line);
    const underline = para.length && !item && !quote && /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
    if (atx || underline) {
      const level = atx ? atx[1].length : underline && underline[1][0] === '=' ? 1 : 2;
      const raw = atx ? atx[2] ?? '' : para.map(l => l.trim()).join(' ');
      if (atx) flush(); else para = [];
      const text = inline(raw.replace(/\s*\{#[^}]*\}\s*$/, ''));
      if (!title && level === 1) title = text;
      if (text) items.push({ k: 'p', x: text, h: level });
      listIndents.length = 0;
      continue;
    }
    if (/^ {0,3}([-*_])([ \t]*\1){2,}[ \t]*$/.test(line)) { flush(); continue; }
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line) && !para.length) continue; // a link's address, listed apart

    const li = ITEM.exec(line);
    if (li && (li[4] ?? '').trim()) {
      flush();
      const indent = li[1].length;
      while (listIndents.length && indent < listIndents[listIndents.length - 1]) listIndents.pop();
      if (!listIndents.length || indent > listIndents[listIndents.length - 1] + 1) listIndents.push(indent);
      item = { marker: /\d/.test(li[2]) ? li[2] : '•', depth: listIndents.length - 1 + quote };
      para = [li[4]];
      continue;
    }
    // a table is a row of cells over a row of dashes
    const next = (lines[i + 1] ?? '').replace(QUOTE, '');
    if (/^\s*\|/.test(line) || (line.includes('|') && /^[ \t|:-]*-[ \t|:-]*$/.test(next) && next.includes('|'))) {
      flush();
      for (; i < lines.length; i++) {
        const row = lines[i].replace(QUOTE, '').trim();
        if (!row.includes('|')) { i--; break; }
        if (/^[|:\- \t]+$/.test(row)) continue;
        emit('row', row.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim()).filter(Boolean).join(' · '));
      }
      continue;
    }
    // indented code, outside lists
    if (/^( {4}|\t)/.test(line) && !para.length && !listIndents.length) { items.push({ k: 'pre', x: line.replace(/^( {4}|\t)/, '') }); continue; }
    if (!para.length && !/^\s/.test(line)) listIndents.length = 0;
    para.push(line);
  }
  flush();
  const sections = toSections(items);
  return { title: title || fallbackTitle, source: 'Markdown file', sections, ...structured(sections) };
}
