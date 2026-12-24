/** Which font a style sheet or element asks for, for HTML and EPUB. Only simple rules are read
 *  (html, body, p and the like, or one class); linked sheets are never fetched. */

/** selector ("body", ".calibre") to its font-family list */
export type FontRules = Map<string, string>;

const TAG = /^(\*|:root|html|body|main|article|section|div|p|span|li|ul|ol|td|blockquote|pre)$/i;

function declared(css: string): string | undefined {
  let found: string | undefined;
  for (const part of css.split(';')) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const k = part.slice(0, at).trim().toLowerCase();
    let v = part.slice(at + 1).replace(/!important/i, '').trim();
    if (k === 'font') v = /(?:\d[\d.]*(?:px|pt|em|rem|%)|x?x-small|small|medium|large|x?x-large)(?:\s*\/\s*[\w.%]+)?\s+(.+)$/i.exec(v)?.[1] ?? '';
    else if (k !== 'font-family') continue;
    if (v && !/^(inherit|initial|unset|revert)$|var\(/i.test(v)) found = v.replace(/["']/g, '').trim();
  }
  return found;
}

export function fontRules(css: string, into: FontRules = new Map()): FontRules {
  const screen = css.replace(/\/\*[\s\S]*?\*\//g, '')
    // print and font-face blocks say nothing about the text on screen
    .replace(/@media[^{]*\bprint\b[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '')
    .replace(/@font-face\s*\{[^{}]*\}/gi, '')
    .replace(/@(import|charset|namespace)[^;{]*;/gi, '');
  for (const rule of screen.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const font = declared(rule[2]);
    if (!font) continue;
    for (const sel of rule[1].split(',')) {
      const s = sel.trim();
      const cls = /^(?:[a-z][a-z0-9]*)?\.([\w-]+)$/i.exec(s);
      if (cls) into.set('.' + cls[1], font);
      else if (TAG.test(s)) into.set(s.toLowerCase(), font);
    }
  }
  return into;
}

/** The font an element sets for itself: inline, else its class, else its tag. */
export function ownFont(el: Element, rules: FontRules): string | undefined {
  const tag = el.localName.toLowerCase();
  const inline = el.getAttribute('style');
  return (inline ? declared(inline) : undefined)
    ?? (el.getAttribute('class') ?? '').split(/\s+/).map(c => rules.get('.' + c)).filter(Boolean).pop()
    ?? (tag === 'font' ? el.getAttribute('face') ?? undefined : undefined)
    ?? rules.get(tag)
    ?? (tag === 'html' ? rules.get(':root') : tag === 'body' && !rules.get('html') ? rules.get('*') : undefined);
}

/** What an element inherits from those around it. */
export function inheritedFont(el: Element, rules: FontRules): string | undefined {
  for (let up = el.parentElement; up; up = up.parentElement) {
    const f = ownFont(up, rules);
    if (f) return f;
  }
  return undefined;
}
