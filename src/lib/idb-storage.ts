/**
 * Minimal IndexedDB key/value helper used by StorageManager's dev fallback.
 *
 * Outside an extension context (e.g. `pnpm dev` in a plain browser tab),
 * StorageManager can't use `chrome.storage.local` (which has the
 * `unlimitedStorage` permission in the real extension). `localStorage` was
 * used as a fallback, but it's capped at ~5-10MB per origin, which a
 * realistic repositories cache can easily exceed (`QuotaExceededError`).
 * IndexedDB has a much larger practical quota, so it's a closer stand-in for
 * `chrome.storage.local` during local development.
 */

const DB_NAME = 'aggregate-repository-search-dev';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
    });
    // Don't cache a failed open: let the next call retry (transient
    // failures, e.g. a temporarily blocked upgrade, shouldn't permanently
    // break storage for the rest of the session).
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  if (!isIndexedDbAvailable()) {
    throw new Error('IndexedDB is not available in this browser/context.');
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new Error(`Failed to read "${key}"`));
  });
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  if (!isIndexedDbAvailable()) {
    throw new Error('IndexedDB is not available in this browser/context.');
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed to write "${key}"`));
  });
}

/** Wipes every key/value pair from the dev-fallback store (used by "Reset all data"). */
export async function idbClear(): Promise<void> {
  if (!isIndexedDbAvailable()) {
    throw new Error('IndexedDB is not available in this browser/context.');
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear IndexedDB store'));
  });
}
