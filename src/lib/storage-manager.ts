import { browserAPI, isExtensionContext } from './browser-api';
import { idbClear, idbGet, idbSet } from './idb-storage';
import type { StorageSchema } from '../types';
import { STORAGE_KEYS } from './storage-keys';

export class StorageManager {
  static async load<K extends keyof StorageSchema>(
    key: K,
    defaultValue?: StorageSchema[K]
  ): Promise<StorageSchema[K]> {
    if (isExtensionContext()) {
      const data = await browserAPI.storage.local.get(key);
      if (!Object.prototype.hasOwnProperty.call(data, key)) {
        if (defaultValue !== undefined) return defaultValue;
        throw new Error(`Key ${key} not found in storage.`);
      }
      return data[key];
    }

    // Dev fallback: IndexedDB. It has a much larger practical quota than
    // localStorage, so it survives realistic repositories caches during
    // `pnpm dev`. One-time migration from a legacy localStorage value, if
    // any (from before this fallback moved off localStorage).
    try {
      const stored = await idbGet<StorageSchema[K]>(key);
      if (stored !== undefined) return stored;
    } catch {
      // IndexedDB unavailable/blocked in this context — fall through to the
      // legacy localStorage read below instead of losing the value.
    }

    const legacyRaw = globalThis.localStorage?.getItem(key);
    if (legacyRaw !== null && legacyRaw !== undefined) {
      const legacyValue = JSON.parse(legacyRaw) as StorageSchema[K];
      try {
        await idbSet(key, legacyValue);
        // Only drop the legacy copy once it's confirmed durably migrated.
        globalThis.localStorage.removeItem(key);
      } catch {
        // Could not migrate (IndexedDB unavailable/blocked) — keep the
        // localStorage copy so the value isn't lost.
      }
      return legacyValue;
    }

    if (defaultValue !== undefined) return defaultValue;
    throw new Error(`Key ${key} not found in storage.`);
  }

  static async save<K extends keyof StorageSchema>(key: K, value: StorageSchema[K]): Promise<void> {
    if (isExtensionContext()) {
      await browserAPI.storage.local.set({ [key]: value });
      return;
    }
    try {
      await idbSet(key, value);
    } catch {
      // IndexedDB unavailable/blocked — fall back to localStorage rather
      // than silently dropping the write (subject to its smaller quota).
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    }
  }

  /** Wipes every piece of data the extension stores (cache, links, favorites, settings...). Used by "Reset all data". */
  static async clearAll(): Promise<void> {
    if (isExtensionContext()) {
      await browserAPI.storage.local.clear();
      return;
    }
    try {
      await idbClear();
    } catch {
      // IndexedDB unavailable/blocked — fall through to clearing the legacy
      // localStorage keys below instead of leaving stale data behind.
    }
    for (const key of Object.values(STORAGE_KEYS)) {
      globalThis.localStorage?.removeItem(key);
    }
  }
}
