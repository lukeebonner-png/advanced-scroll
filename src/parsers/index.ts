/** The seven v1 formats. Everything runs in this tab; no file leaves the device. */
import { assemble, type RawDocument } from '../engine/assemble';
import type { DocumentSource } from '../engine/schema';

export const ACCEPT = '.txt,.pdf,.md,.markdown,.epub,.html,.htm,.docx,.json';

const EXCLUDED: Record<string, string> = {
  doc: 'Legacy Word .doc is not supported; save it as .docx.',
  rtf: 'RTF is not supported in v1.',
  odt: 'ODT is not supported in v1.',
  tex: 'LaTeX is not supported in v1.',
};

export const extensionOf = (name: string) => (/\.([^.\\/]+)$/.exec(name)?.[1] ?? '').toLowerCase();

export async function parseFile(file: File, onProgress?: (done: number, total: number) => void): Promise<DocumentSource> {
  const ext = extensionOf(file.name);
  const title = file.name.replace(/\.[^.]+$/, '') || 'Untitled';
  if (EXCLUDED[ext]) throw new Error(EXCLUDED[ext]);
  let raw: RawDocument;
  switch (ext) {
    case 'txt': raw = (await import('./txt')).parseText(await file.text(), title); break;
    case 'md': case 'markdown': raw = (await import('./markdown')).parseMarkdown(await file.text(), title); break;
    case 'html': case 'htm': raw = (await import('./html')).parseHtml(await file.text(), title); break;
    case 'pdf': raw = await (await import('./pdf')).parsePdf(await file.arrayBuffer(), title, onProgress); break;
    case 'epub': raw = await (await import('./epub')).parseEpub(await file.arrayBuffer(), title); break;
    case 'docx': raw = await (await import('./docx')).parseDocx(await file.arrayBuffer(), title); break;
    case 'json': return (await import('./json')).parseNative(await file.text());
    default: throw new Error(`Unsupported file type${ext ? ` .${ext}` : ''}. Use .txt, .pdf, .md, .epub, .html, .docx or .json.`);
  }
  return assemble(raw);
}
