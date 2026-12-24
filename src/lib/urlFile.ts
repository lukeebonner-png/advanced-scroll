/** Loading a document from a link: the browser fetches it directly (no server, no proxy),
 *  and the result becomes a File that goes through the same parseFile pipeline as an upload. */
import { ACCEPT } from '../parsers';

export const URL_NOTE = 'Your browser fetches files straight from the link, with no server in between, so only links whose site allows direct browser access will load.';

export const CORS_ERROR = 'That link could not be loaded. Because Advanced Scroll has no server, your browser asks the other site for the file directly, and browsers block that unless the site allows it. You can save the file and upload it instead.';

const SUPPORTED = new Set(ACCEPT.split(',').map(s => s.slice(1)));

/** Content types that name one of the supported formats. */
const BY_TYPE: Record<string, string> = {
  'text/plain': 'txt',
  'application/pdf': 'pdf',
  'text/markdown': 'md',
  'text/x-markdown': 'md',
  'application/epub+zip': 'epub',
  'text/html': 'html',
  'application/xhtml+xml': 'html',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/json': 'json',
  'text/json': 'json',
};

export class UrlError extends Error {}

/** Checks the typed address. Only http:// and https:// links are accepted. */
export function checkUrl(input: string): URL {
  const text = input.trim();
  if (!text) throw new UrlError('Enter a link to a file, starting with https://.');
  let url: URL;
  try { url = new URL(text); } catch { throw new UrlError('That doesn’t look like a link. Enter a full address starting with https://.'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UrlError('Only links that start with http:// or https:// can be loaded.');
  }
  return url;
}

const extOf = (name: string) => (/\.([^.\\/]+)$/.exec(name)?.[1] ?? '').toLowerCase();

function dispositionName(header: string | null): string {
  if (!header) return '';
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const raw = (star?.[1] ?? plain?.[1] ?? '').trim();
  try { return decodeURIComponent(raw).replace(/[\\/]/g, '_'); } catch { return raw.replace(/[\\/]/g, '_'); }
}

function pathName(url: URL): string {
  const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
  try { return decodeURIComponent(last).replace(/[\\/]/g, '_'); } catch { return last; }
}

/** Picks the file name (with a supported extension when one can be found) from the
 *  Content-Disposition header, the URL path, and the Content-Type header. */
export function inferFileName(url: URL, contentType: string | null, disposition: string | null): string {
  const fromHeader = dispositionName(disposition);
  const fromPath = pathName(url);
  const named = fromHeader || fromPath;
  if (SUPPORTED.has(extOf(fromHeader))) return fromHeader;
  if (SUPPORTED.has(extOf(fromPath))) return fromPath;
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  const ext = BY_TYPE[type];
  const base = named.replace(/\.[^.]+$/, '') || 'document';
  if (ext) return `${base}.${ext}`;
  if (named && extOf(named)) return named; // let parseFile give its own "unsupported" or excluded-format message
  const shown = named || url.hostname;
  throw new UrlError(`Couldn’t tell what kind of file “${shown}” is. Use a link to a .txt, .pdf, .md, .epub, .html, .docx or .json file.`);
}

/** Fetches the link in the browser and returns it as a File for parseFile. */
export async function fileFromUrl(input: string, fetcher: typeof fetch = fetch): Promise<File> {
  const url = checkUrl(input);
  let res: Response;
  try {
    res = await fetcher(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' });
  } catch {
    throw new UrlError(CORS_ERROR);
  }
  if (!res.ok) {
    throw new UrlError(`That link answered with an error (${res.status}${res.statusText ? ` ${res.statusText}` : ''}). Check the address, or save the file and upload it instead.`);
  }
  const name = inferFileName(url, res.headers.get('content-type'), res.headers.get('content-disposition'));
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type });
}
