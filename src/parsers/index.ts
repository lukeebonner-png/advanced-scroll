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

/** Text files are usually UTF-8; older ones may be UTF-16 (with a byte order mark) or Windows-1252. */
export async function readText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export async function parseFile(file: File, onProgress?: (done: number, total: number) => void): Promise<DocumentSource> {
  const ext = extensionOf(file.name);
  const title = file.name.replace(/\.[^.]+$/, '') || 'Untitled';
  if (EXCLUDED[ext]) throw new Error(EXCLUDED[ext]);
  let raw: RawDocument;
  switch (ext) {
    case 'txt': raw = (await import('./txt')).parseText(await readText(file), title); break;
    case 'md': case 'markdown': raw = (await import('./markdown')).parseMarkdown(await readText(file), title); break;
    case 'html': case 'htm': raw = (await import('./html')).parseHtml(await readText(file), title); break;
    case 'pdf': raw = await (await import('./pdf')).parsePdf(await file.arrayBuffer(), title, onProgress); break;
    case 'epub': raw = await (await import('./epub')).parseEpub(await file.arrayBuffer(), title); break;
    case 'docx': raw = await (await import('./docx')).parseDocx(await file.arrayBuffer(), title); break;
    case 'json': return (await import('./json')).parseNative(await readText(file));
    default: throw new Error(`Unsupported file type${ext ? ` .${ext}` : ''}. Use .txt, .pdf, .md, .epub, .html, .docx or .json.`);
  }
  return assemble(raw);
}
