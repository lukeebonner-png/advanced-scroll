/** Word: mammoth maps the Heading 1–3 styles to h1–h3, then the HTML rules apply. */
import mammoth from 'mammoth/mammoth.browser';
import type { RawDocument } from '../engine/assemble';
import { parseHtml } from './html';

export async function parseDocx(data: ArrayBuffer, title: string): Promise<RawDocument> {
  const { value } = await mammoth.convertToHtml({ arrayBuffer: data }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) });
  return { ...parseHtml(value, title), title, source: 'Word document' };
}
