import type { Provider, ProviderFetchResult, ProviderRateLimit, ProviderRepo } from './types';

/** Raw shape (subset) of a repo object as returned by the Codeberg (Gitea) REST API v1. */
interface CodebergApiRepo {
  name: string;
  html_url: string;
  language: string;
  fork: boolean;
  archived: boolean;
  owner: { login: string };
}

function toProviderRepo(r: CodebergApiRepo): ProviderRepo {
  return {
    name: r.name,
    org: r.owner.login,
    url: r.html_url,
    language: r.language ? r.language.toLowerCase() : '',
    fork: r.fork,
    archived: r.archived,
  };
}

async function fetchOrgRepos(
  org: string,
  token: string | null,
  // Codeberg's rate-limit headers use a non-standard quoted format
  // (`ratelimit: "baseline";r=1986;t=600`); not worth parsing into
  // `ProviderRateLimit`, so `onProgress` never reports one for this
  // provider.
  onProgress?: (page: number, rateLimit?: ProviderRateLimit | null) => void,
  signal?: AbortSignal
): Promise<ProviderFetchResult> {
  const allRepos: ProviderRepo[] = [];
  let page = 1;

  try {
    while (true) {
      if (signal?.aborted) return { org, repos: allRepos, error: 'Cancelled' };

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `token ${token}`;

      const response = await fetch(
        `https://codeberg.org/api/v1/orgs/${encodeURIComponent(org)}/repos?limit=50&page=${page}`,
        { headers, signal }
      );

      onProgress?.(page, null);

      if (response.status === 404) return { org, repos: [], error: 'Organization not found' };
      if (response.status === 401) return { org, repos: [], error: 'Authentication expired.' };
      if (response.status === 403) return { org, repos: [], error: 'Access denied.' };
      if (!response.ok) return { org, repos: [], error: `HTTP ${response.status}` };

      const repos: CodebergApiRepo[] = await response.json();
      if (repos.length === 0) break;
      allRepos.push(...repos.map(toProviderRepo));
      page++;
    }
    return { org, repos: allRepos };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      return { org, repos: allRepos, error: 'Cancelled' };
    return {
      org,
      repos: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export const codebergProvider: Provider = {
  id: 'codeberg',
  label: 'Codeberg',
  hostname: 'codeberg.org',
  supportsLogin: false,
  fetchOrgRepos,
};
