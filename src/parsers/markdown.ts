/** Markdown: sections from #, ## and ###; deeper headings become sub-headings. Inline marks are
 *  reduced to their text. */
import type { RawDocument, RawSection } from '../engine/assemble';
import type { Level } from '../engine/schema';

export function inline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\](\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(?<![\w*])[*_](?!\s)(.+?)(?<!\s)[*_](?![\w*])/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, '$1')
    .trim();
}

export function parseMarkdown(md: string, fallbackTitle: string): RawDocument {
  const lines = md.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
  const sections: RawSection[] = [];
  let cur: RawSection = { blocks: [] }, para: string[] = [], fence = false, title = '';
  const flush = () => {
    const x = inline(para.join(' '));
    if (x) cur.blocks.push({ k: 'p', x });
    para = [];
  };
  const start = (heading: string, level: Level) => {
    flush();
    if (cur.blocks.length || cur.heading) sections.push(cur);
    cur = { heading, level, blocks: [] };
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) { flush(); fence = !fence; continue; }
    if (fence) { cur.blocks.push({ k: 'pre', x: line }); continue; }
    const atx = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    const setext = para.length === 1 && /^(=+|-+)\s*$/.exec(line);
    if (atx || setext) {
      const depth = atx ? atx[1].length : setext && setext[1][0] === '=' ? 1 : 2;
      const text = inline(atx ? atx[2] : para.pop()!);
      if (!title && depth === 1) title = text;
      if (depth <= 3) start(text, depth as Level);
      else { flush(); cur.blocks.push({ k: 'h', x: text }); }
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const marker = /\d/.test(item[2]) ? item[2] : '•';
      cur.blocks.push({ k: 'li', x: `${marker} ${inline(item[3])}`, i: Math.min(3, Math.floor(item[1].length / 2)) });
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush();
      if (!/^[\s|:-]+$/.test(line)) cur.blocks.push({ k: 'row', x: line.split('|').map(inline).filter(Boolean).join(' · ') });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); continue; }
    para.push(line.replace(/^\s*>\s?/, '').trim());
  }
  flush();
  if (cur.blocks.length || cur.heading) sections.push(cur);
  return { title: title || fallbackTitle, source: 'Markdown file', sections };
}
