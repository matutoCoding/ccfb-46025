import type { Scheme } from './types';

const DB_NAME = 'movement-decoration-studio';
const DB_VERSION = 1;
const STORE = 'schemes';
const META_KEY = '__meta__';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => {
          t.oncomplete = () => {
            db.close();
            resolve(req.result);
          };
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      }),
  );
}

export interface SchemeMeta {
  id: string;
  name: string;
  note: string;
  updatedAt: number;
  createdAt: number;
}

export const storage = {
  async save(scheme: Scheme): Promise<void> {
    await tx('readwrite', (s) => s.put(scheme));
  },

  async load(id: string): Promise<Scheme | undefined> {
    return tx('readonly', (s) => s.get(id));
  },

  async list(): Promise<SchemeMeta[]> {
    const all = await tx<Scheme[]>('readonly', (s) => s.getAll());
    return all
      .filter((x) => x.id !== META_KEY)
      .map(({ id, name, note, updatedAt, createdAt }) => ({ id, name, note, updatedAt, createdAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async remove(id: string): Promise<void> {
    await tx('readwrite', (s) => s.delete(id));
  },

  /** 记住最近打开的方案 id */
  async setLastId(id: string | null): Promise<void> {
    await tx('readwrite', (s) => s.put({ id: META_KEY, lastId: id }));
  },

  async getLastId(): Promise<string | null> {
    const row = await tx<{ lastId: string | null } | undefined>('readonly', (s) => s.get(META_KEY));
    return row?.lastId ?? null;
  },
};

export function newSchemeId(): string {
  return `scheme-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
