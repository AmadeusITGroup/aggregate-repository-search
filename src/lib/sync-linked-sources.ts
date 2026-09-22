import { StorageManager } from './storage-manager';
import { STORAGE_KEYS } from './storage-keys';
import { RepositoriesCache } from './repositories-cache';
import { browserAPI, ensureHostPermission, isExtensionContext } from './browser-api';
import {
  parseCompressedBuffer,
  parseSourceMetadata,
  shouldSkipTarballDownload,
  mergeLinkedRepos,
} from './linked-source-sync';
import type { RepositoryProp, LinkedSource } from '../types';

/**
 * Default number of hours between automatic background syncs of linked
 * sources (168h = 1 week). Used both as the storage default and as the
 * fallback when scheduling the background alarm.
 */
export const DEFAULT_SYNC_INTERVAL_HOURS = 168;

/** Result of a single `fetchAndSyncSource` call, used to update `LinkedSource` bookkeeping. */
export interface SyncResult {
  /** The manifest's `version`, if `source.url` pointed at a manifest that provided one. */
  version?: string;
  /** True when the tarball download/parse/merge was skipped (version unchanged). */
  skipped: boolean;
}

/** Fetches `url`, throwing a user-friendly error on permission/network/HTTP failure. */
async function fetchArrayBuffer(url: string): Promise<ArrayBuffer> {
  const granted = await ensureHostPermission(url);
  if (!granted) {
    throw new Error(
      `Permission to access ${new URL(url).origin} was denied. Grant access when prompted to load this link.`
    );
  }
  let response: Response;
  try {
    response = await fetch(url);
  } catch (cause) {
    throw new Error(
      `Could not reach ${url}. This is often caused by the server not allowing cross-origin requests (CORS) or by a network error.`,
      { cause }
    );
  }
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return response.arrayBuffer();
}

export async function loadCurrentRepositories(): Promise<RepositoryProp[]> {
  try {
    return await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE);
  } catch {
    return [];
  }
}

export async function persistCache(
  repositories: RepositoryProp[],
  updatedAt?: string
): Promise<void> {
  const cache = new RepositoriesCache();
  cache.update(repositories);
  const orgs = [...new Set(repositories.map(r => r.org))].sort();

  await Promise.all([
    StorageManager.save(STORAGE_KEYS.REPOSITORIES_CACHE, cache.get_repositories()),
    StorageManager.save(STORAGE_KEYS.ORGS, orgs),
    ...(updatedAt ? [StorageManager.save(STORAGE_KEYS.CACHE_UPDATED_AT, updatedAt)] : []),
  ]);

  if (isExtensionContext()) {
    browserAPI.runtime
      .sendMessage({
        type: 'UPDATE_REPOSITORIES_CACHE',
        data: cache.get_repositories(),
      })
      .catch(() => {});
  }
}

/**
 * Fetches `source.url` and syncs its repositories into the shared cache. The
 * URL may point directly at a compressed tarball (as before), or at a small
 * `latest.json`-style manifest carrying a tarball pointer and an opaque
 * `version`; this is auto-detected by trying to parse the response as a
 * manifest first. When the manifest's `version` matches the last one seen
 * for this link, the (potentially large) tarball download is skipped
 * entirely. Shared by the options page UI (manual load/refresh/"Sync all")
 * and the background service worker (scheduled/startup sync), so both stay
 * behaviorally identical.
 */
export async function fetchAndSyncSource(source: LinkedSource): Promise<SyncResult> {
  const buffer = await fetchArrayBuffer(source.url);
  const metadata = parseSourceMetadata(buffer, source.url);

  if (metadata) {
    if (shouldSkipTarballDownload(source, metadata)) {
      return { version: metadata.version, skipped: true };
    }
    const tarballBuffer = await fetchArrayBuffer(metadata.tarballUrl);
    const { repoProps, updatedAt } = await parseCompressedBuffer(tarballBuffer);
    const existing = await loadCurrentRepositories();
    const merged = mergeLinkedRepos(existing, source, repoProps);
    await persistCache(merged, metadata.updatedAt ?? updatedAt);
    return { version: metadata.version, skipped: false };
  }

  const { repoProps, updatedAt } = await parseCompressedBuffer(buffer);
  const existing = await loadCurrentRepositories();
  const merged = mergeLinkedRepos(existing, source, repoProps);
  await persistCache(merged, updatedAt);
  return { version: undefined, skipped: false };
}

/** Applies a `fetchAndSyncSource` result onto a `LinkedSource`'s sync bookkeeping fields. */
export function applySyncResult(source: LinkedSource, result: SyncResult): LinkedSource {
  const updated: LinkedSource = { ...source, lastSyncedAt: new Date().toISOString() };
  if (result.version !== undefined) {
    updated.lastVersion = result.version;
  } else {
    delete updated.lastVersion;
  }
  return updated;
}

/**
 * Syncs every linked source sequentially, returning the updated
 * `LinkedSource[]` (with refreshed `lastSyncedAt`/`lastVersion` on success)
 * and any per-source error messages. A failure on one source doesn't stop
 * the others from being attempted. Shared by the manual "Sync all" action
 * and the scheduled/startup background sync.
 */
export async function syncAllLinkedSources(
  sources: LinkedSource[],
  onProgress?: (url: string | null) => void
): Promise<{ updatedSources: LinkedSource[]; errors: string[] }> {
  const errors: string[] = [];
  const updatedSources = [...sources];
  for (let i = 0; i < updatedSources.length; i++) {
    const source = updatedSources[i];
    onProgress?.(source.url);
    try {
      const result = await fetchAndSyncSource(source);
      updatedSources[i] = applySyncResult(source, result);
    } catch (error) {
      errors.push(`${source.url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  onProgress?.(null);
  return { updatedSources, errors };
}
