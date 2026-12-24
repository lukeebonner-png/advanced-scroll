/** Native schema JSON: checked, then read as it stands. */
import { memoryLoader } from '../engine/assemble';
import { BLOCK_KINDS, SCHEMA_VERSION, type DocumentSource, type NativeDocument } from '../engine/schema';

export class SchemaError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export function validateNative(data: unknown): NativeDocument {
  const fail = (msg: string): never => { throw new SchemaError(`Not a valid Advanced Scroll document: ${msg}`); };
  const obj = (v: unknown, at: string): Obj => (isObj(v) ? v : fail(`${at} must be an object`));
  const arr = (v: unknown, at: string): unknown[] => (Array.isArray(v) ? v : fail(`${at} must be an array`));
  const str = (o: Obj, k: string, at: string) => { if (typeof o[k] !== 'string') fail(`${at}.${k} must be a string`); return o[k] as string; };
  const num = (o: Obj, k: string, at: string, min: number, max = Infinity) => {
    const v = o[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`${at}.${k} must be a number from ${min}${max === Infinity ? ' up' : ` to ${max}`}`);
    return v as number;
  };
  const level = (o: Obj, at: string) => { if (![0, 1, 2, 3].includes(o.level as number)) fail(`${at}.level must be 0, 1, 2 or 3`); };

  const root = obj(data, 'the file');
  const missing = ['manifest', 'scrollMap', 'subsectionIndex', 'sections'].filter(k => root[k] === undefined);
  if (missing.length) fail(`it has no ${missing.join(', ')}. A .json import must be in the Advanced Scroll native schema (see the sample on the Import page)`);
  const m = obj(root.manifest, 'manifest');
  if (m.schemaVersion !== SCHEMA_VERSION) fail(`manifest.schemaVersion must be ${SCHEMA_VERSION}`);
  for (const k of ['id', 'title', 'source', 'license', 'pageLabeling']) str(m, k, 'manifest');
  const pageCount = num(m, 'pageCount', 'manifest', 1, 1_000_000);
  num(m, 'wordCount', 'manifest', 0);
  if (m.pageLabels !== undefined) arr(m.pageLabels, 'manifest.pageLabels').forEach((v, i) => { if (typeof v !== 'string') fail(`manifest.pageLabels[${i}] must be a string`); });

  const ids = new Set<string>();
  const sections = arr(root.sections, 'sections');
  if (!sections.length) fail('sections is empty');
  sections.forEach((v, i) => {
    const s = obj(v, `sections[${i}]`), at = `sections[${i}]`;
    const id = str(s, 'id', at);
    if (ids.has(id)) fail(`${at}.id "${id}" is repeated`);
    ids.add(id);
    str(s, 'heading', at); level(s, at);
    arr(s.blocks, `${at}.blocks`).forEach((bv, j) => {
      const b = obj(bv, `${at}.blocks[${j}]`);
      str(b, 'x', `${at}.blocks[${j}]`);
      if (!(BLOCK_KINDS as readonly unknown[]).includes(b.k)) fail(`${at}.blocks[${j}].k must be one of ${BLOCK_KINDS.join(', ')}`);
      // optional fields the reader draws from
      const bat = `${at}.blocks[${j}]`;
      if (b.i !== undefined) num(b, 'i', bat, 0, 20);
      for (const k of ['n', 'r']) if (b[k] !== undefined) str(b, k, bat);
      if (b.s !== undefined) {
        const end = (b.x as string).length;
        arr(b.s, `${bat}.s`).forEach((sv, n) => {
          const ok = Array.isArray(sv) && sv.length === 3 && sv.every(v => Number.isInteger(v)) && sv[0] >= 0 && sv[0] <= sv[1] && sv[1] <= end;
          if (!ok) fail(`${bat}.s[${n}] must be [start, end, style] within the text`);
        });
      }
    });
  });

  const map = arr(root.scrollMap, 'scrollMap');
  if (map.length !== sections.length) fail('scrollMap needs exactly one entry per section, in order');
  let prev = 0;
  map.forEach((v, i) => {
    const at = `scrollMap[${i}]`, e = obj(v, at);
    if (str(e, 'id', at) !== (sections[i] as Obj).id) fail(`${at}.id does not match sections[${i}].id`);
    for (const k of ['heading', 'label', 'pageLabel', 'chunkId']) str(e, k, at);
    level(e, at);
    num(e, 'pageIndex', at, 0, pageCount - 1);
    num(e, 'renderCost', at, 0);
    const r = num(e, 'scrollRatio', at, 0, 1);
    if (r < prev) fail(`${at}.scrollRatio goes backwards`);
    prev = r;
  });

  let last = 0;
  arr(root.subsectionIndex, 'subsectionIndex').forEach((v, i) => {
    const at = `subsectionIndex[${i}]`, e = obj(v, at);
    if (!ids.has(str(e, 'id', at))) fail(`${at}.id names no section`);
    str(e, 'label', at); str(e, 'pageLabel', at); level(e, at);
    num(e, 'pageIndex', at, 0, pageCount - 1);
    const r = num(e, 'ratio', at, 0, 1);
    if (r < last) fail(`${at}.ratio goes backwards`);
    last = r;
  });
  return data as NativeDocument;
}

export function parseNative(text: string): DocumentSource {
  let data: unknown;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) {
    const message = (e as Error).message;
    // some browsers give only a character position; say which line that is
    const at = /position (\d+)/.exec(message);
    const where = at && !/line \d+/.test(message) ? ` (line ${text.slice(0, Number(at[1])).split('\n').length})` : '';
    throw new SchemaError(`Not valid JSON: ${message}${where}`);
  }
  const d = validateNative(data);
  // one chunk holds everything, whatever chunking the file was written with
  const scrollMap = d.scrollMap.map(e => ({ ...e, chunkId: 'all' }));
  const manifest = { ...d.manifest, sectionCount: d.sections.length, entryCount: d.subsectionIndex.length, chunks: [{ id: 'all', path: '', firstSection: 0, sectionCount: d.sections.length }] };
  return { manifest, scrollMap, subsectionIndex: d.subsectionIndex, loadChunk: memoryLoader([{ id: 'all', sections: d.sections }]) };
}
