/** A tiny in-memory IndexedDB for tests: enough for open/upgrade, put, get, getAll, delete and an index. */
type Handler = ((e?: unknown) => void) | null;

class Req {
  result: unknown; error: unknown = null;
  onsuccess: Handler = null; onerror: Handler = null; onupgradeneeded: Handler = null; onblocked: Handler = null;
}

class Store {
  rows = new Map<string, Record<string, unknown>>();
  indexes = new Map<string, string>();
  constructor(public tx: Tx, public name: string, public keyPath: string) {}
  createIndex(name: string, keyPath: string) { this.indexes.set(name, keyPath); }
  private clone<T>(v: T): T { return structuredClone(v); }
  put(value: Record<string, unknown>) { const r = new Req(); const v = this.clone(value); this.rows.set(String(v[this.keyPath]), v); this.tx.later(() => { r.result = v[this.keyPath]; r.onsuccess?.(); }); return r; }
  get(key: string) { const r = new Req(); this.tx.later(() => { const v = this.rows.get(key); r.result = v ? this.clone(v) : undefined; r.onsuccess?.(); }); return r; }
  getAll() { const r = new Req(); this.tx.later(() => { r.result = [...this.rows.values()].map(v => this.clone(v)); r.onsuccess?.(); }); return r; }
  delete(key: string) { const r = new Req(); this.rows.delete(key); this.tx.later(() => { r.onsuccess?.(); }); return r; }
  index(name: string) {
    const kp = this.indexes.get(name)!;
    return { getAll: (key: string) => { const r = new Req(); this.tx.later(() => { r.result = [...this.rows.values()].filter(v => v[kp] === key).map(v => this.clone(v)); r.onsuccess?.(); }); return r; } };
  }
}

class Tx {
  oncomplete: Handler = null; onerror: Handler = null; onabort: Handler = null;
  error: unknown = null;
  pending = 0; finished = false;
  constructor(public db: Db, public failWith: unknown = null) {}
  store() { return new Store(this, 'saved', 'id'); }
  objectStore() { const s = this.db.stores.get('saved')!; return Object.assign(new Store(this, 'saved', 'id'), { rows: s.rows, indexes: s.indexes, put: s.put.bind(Object.assign(s, { tx: this })) }); }
  later(fn: () => void) {
    this.pending++;
    queueMicrotask(() => { fn(); if (--this.pending === 0) queueMicrotask(() => { if (this.failWith) { this.error = this.failWith; this.onabort?.(); } else this.oncomplete?.(); }); });
  }
}

class Db {
  stores = new Map<string, Store>();
  objectStoreNames = { contains: (n: string) => this.stores.has(n) };
  createObjectStore(name: string, opts: { keyPath: string }) { const s = new Store(new Tx(this), name, opts.keyPath); this.stores.set(name, s); return s; }
  transaction() { return new Tx(this, this.owner.failNext); }
  close() {}
  constructor(public owner: FakeIdb) {}
}

export class FakeIdb {
  dbs = new Map<string, Db>();
  failNext: unknown = null;
  open() {
    const r = new Req();
    queueMicrotask(() => {
      let db = this.dbs.get('advanced-scroll');
      const fresh = !db;
      if (!db) { db = new Db(this); this.dbs.set('advanced-scroll', db); }
      r.result = db;
      if (fresh) r.onupgradeneeded?.();
      r.onsuccess?.();
    });
    return r;
  }
  /** Raw access for planting corrupted records. */
  raw() { return this.dbs.get('advanced-scroll')!.stores.get('saved')!.rows; }
}

export function installFakeIdb(): FakeIdb {
  const fake = new FakeIdb();
  Object.defineProperty(globalThis, 'indexedDB', { value: fake, configurable: true, writable: true });
  return fake;
}
