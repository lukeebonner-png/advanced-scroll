/** PDF text items, put back into lines and paragraphs by their positions. Pure. */
export interface TextItem { str: string; transform: number[]; height: number; hasEOL?: boolean }

export function itemsToParagraphs(items: readonly TextItem[]): string[] {
  const lines: { y: number; h: number; text: string }[] = [];
  let text = '', y = 0, h = 0;
  const flush = () => {
    if (text.trim()) lines.push({ y, h: h || 10, text: text.replace(/\s+/g, ' ').trim() });
    text = ''; h = 0;
  };
  for (const it of items) {
    const iy = it.transform[5];
    if (text && Math.abs(iy - y) > Math.max(2, (h || it.height) * 0.5)) flush();
    if (!text) y = iy;
    text += it.str;
    h = Math.max(h, it.height);
    if (it.hasEOL) flush();
  }
  flush();
  const out: string[] = [];
  let para = '';
  lines.forEach((l, i) => {
    const prev = lines[i - 1];
    const gap = prev ? prev.y - l.y : 0;
    if (para && (gap > prev!.h * 1.7 || gap < 0 || Math.abs(l.h - prev!.h) > 1.5)) { out.push(para); para = ''; }
    para = para ? (/[A-Za-z]-$/.test(para) ? para.slice(0, -1) + l.text : `${para} ${l.text}`) : l.text;
  });
  if (para) out.push(para);
  return out;
}
