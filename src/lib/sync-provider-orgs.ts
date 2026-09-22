import { loadCurrentRepositories, persistCache } from './sync-linked-sources';
import type { Provider } from './providers/types';
import type { RepositoryProp } from '../types';

/** Extracts a repo's org for the given provider from its URL, if it belongs to that provider's hostname. */
function orgForProvider(url: string, provider: Provider): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== provider.hostname) return null;
    return parsed.pathname.split('/').filter(Boolean)[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Fetches every given organization's repos from `provider` and merges them
 * into the shared repositories cache, replacing any previously cached repos
 * belonging to those same organizations on that provider (a fresh fetch is
 * authoritative: a repo missing from it is assumed deleted/renamed/no
 * longer visible). `token` may be `null` for public-only, unauthenticated
 * access — used by the background script, which has no interactive login
 * session, subject to the provider's lower unauthenticated rate limit.
 */
export async function syncProviderOrgs(
  provider: Provider,
  orgs: string[],
  token: string | null,
  onProgress?: (org: string, status: 'loading' | 'success' | 'error', detail?: string) => void
): Promise<{ errors: string[] }> {
  if (orgs.length === 0) return { errors: [] };

  const existing = await loadCurrentRepositories();
  const orgSet = new Set(orgs);
  const keptRepos = existing.filter(repo => {
    const repoOrg = orgForProvider(repo.url, provider);
    return repoOrg === null || !orgSet.has(repoOrg);
  });

  const errors: string[] = [];
  const newRepos: RepositoryProp[] = [];
  let fetchedAny = false;

  for (const org of orgs) {
    onProgress?.(org, 'loading');
    const result = await provider.fetchOrgRepos(org, token);
    if (result.error) {
      errors.push(`${org}: ${result.error}`);
      onProgress?.(org, 'error', result.error);
      continue;
    }
    newRepos.push(
      ...result.repos.map(r => ({
        preference: 0,
        name: r.name,
        lowerCaseName: r.name.toLowerCase(),
        org: r.org,
        lowerCaseOrg: r.org.toLowerCase(),
        url: r.url,
        language: r.language,
        fork: r.fork,
        archived: r.archived,
      }))
    );
    fetchedAny = true;
    onProgress?.(org, 'success', `${result.repos.length} repos`);
  }

  if (fetchedAny) {
    const merged = [...keptRepos, ...newRepos];
    const seen = new Set<string>();
    const deduped = merged.filter(r => {
      if (seen.has(r.url)) return false;
      seen.add(r.url);
      return true;
    });
    await persistCache(deduped, new Date().toISOString());
  }

  return { errors };
}
