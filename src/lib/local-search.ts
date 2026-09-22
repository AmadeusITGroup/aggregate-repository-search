/**
 * Dev-only fallbacks that replicate what `background.ts` does for the popup,
 * but running entirely in-page (backed by IndexedDB via StorageManager).
 *
 * This lets the popup/options UI be exercised with `pnpm dev` in a regular
 * browser tab, without loading the extension in Chrome/Firefox. It is only
 * ever used when `isExtensionContext()` is false, so it has no effect on the
 * packaged extension.
 */
import { RepositoriesCache } from './repositories-cache';
import { RankingStrategy } from './ranking-strategy';
import { StorageManager } from './storage-manager';
import { STORAGE_KEYS } from './storage-keys';
import { getSuggestions, toSuggestion } from './search-engine';
import type { SearchSuggestion, PinnedRepo, RepositoryProp } from '../types';

async function loadCache(): Promise<RepositoriesCache> {
  const cache = new RepositoriesCache();
  try {
    cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE, []));
  } catch {
    /* empty */
  }
  return cache;
}

async function loadStrategy(): Promise<RankingStrategy> {
  const strategy = new RankingStrategy();
  try {
    const data = await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY);
    strategy.import(data);
  } catch {
    /* empty */
  }
  return strategy;
}

async function loadFavoriteOrgs(): Promise<string[]> {
  try {
    return await StorageManager.load(STORAGE_KEYS.FAVORITE_ORGS, []);
  } catch {
    return [];
  }
}

async function loadPinned(): Promise<PinnedRepo[]> {
  try {
    return await StorageManager.load(STORAGE_KEYS.PINNED_REPOS, []);
  } catch {
    return [];
  }
}

export async function localSearch(query: string, maxSuggestions = 30): Promise<SearchSuggestion[]> {
  const [cache, strategy, favoriteOrgs, pinned] = await Promise.all([
    loadCache(),
    loadStrategy(),
    loadFavoriteOrgs(),
    loadPinned(),
  ]);
  return getSuggestions(
    query,
    strategy,
    cache,
    favoriteOrgs,
    pinned.map(p => p.url),
    maxSuggestions
  );
}

export async function localPinnedSuggestions(): Promise<SearchSuggestion[]> {
  const [pinned, cache] = await Promise.all([loadPinned(), loadCache()]);
  if (pinned.length === 0) return [];
  const repoByUrl = new Map(cache.get_repositories().map(r => [r.url, r]));
  return pinned
    .map(p => repoByUrl.get(p.url))
    .filter((r): r is RepositoryProp => !!r)
    .map(item => toSuggestion(item, true));
}

export async function localReorderPinned(orderedUrls: string[]): Promise<void> {
  const pinned = await loadPinned();
  const byUrl = new Map(pinned.map(p => [p.url, p]));
  const reordered = orderedUrls.map(url => byUrl.get(url)).filter((p): p is PinnedRepo => !!p);
  await StorageManager.save(STORAGE_KEYS.PINNED_REPOS, reordered);
}

export async function localRepoCount(): Promise<number> {
  const cache = await loadCache();
  return cache.length();
}

export async function localFilterOptions(): Promise<{ orgs: string[]; languages: string[] }> {
  const cache = await loadCache();
  const repos = cache.get_repositories();
  const orgs = [...new Set(repos.map(r => r.org))].sort();
  const languages = [...new Set(repos.map(r => r.language).filter(l => l && l !== ''))].sort();
  return { orgs, languages };
}

export async function localTogglePin(url: string): Promise<boolean> {
  const pinned = await loadPinned();
  const idx = pinned.findIndex(p => p.url === url);
  const nowPinned = idx < 0;
  if (idx >= 0) {
    pinned.splice(idx, 1);
  } else {
    pinned.push({ url, pinnedAt: Date.now() });
  }
  await StorageManager.save(STORAGE_KEYS.PINNED_REPOS, pinned);
  return nowPinned;
}

export async function localRecordSelection(url: string): Promise<void> {
  const cache = await loadCache();
  if (!cache.has(url)) return;
  const strategy = await loadStrategy();
  strategy.update(url);
  await StorageManager.save(STORAGE_KEYS.RANKING_STRATEGY, strategy.export());
}
