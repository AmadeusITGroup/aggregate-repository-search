import type { Provider, ProviderFetchResult, ProviderRateLimit, ProviderRepo } from './types';

/** Raw shape of a repo object as returned by the GitHub REST API. */
interface GitHubApiRepo {
  name: string;
  html_url: string;
  language: string | null;
  owner: { login: string };
  fork: boolean;
  archived: boolean;
}

function toProviderRepo(r: GitHubApiRepo): ProviderRepo {
  return {
    name: r.name,
    org: r.owner.login,
    url: r.html_url,
    language: r.language?.toLowerCase() ?? '',
    fork: r.fork,
    archived: r.archived,
  };
}

function parseRateLimit(response: Response): ProviderRateLimit | null {
  const remaining = response.headers.get('x-ratelimit-remaining');
  const limit = response.headers.get('x-ratelimit-limit');
  const reset = response.headers.get('x-ratelimit-reset');
  if (remaining == null || limit == null || reset == null) return null;
  return {
    remaining: parseInt(remaining, 10),
    limit: parseInt(limit, 10),
    resetAt: new Date(parseInt(reset, 10) * 1000),
  };
}

function formatResetTime(resetAt: Date): string {
  const diffMs = resetAt.getTime() - Date.now();
  if (diffMs <= 0) return 'now';
  const mins = Math.ceil(diffMs / 60000);
  return mins === 1 ? '1 minute' : `${mins} minutes`;
}

async function fetchOrgRepos(
  org: string,
  token: string | null,
  onProgress?: (page: number, rateLimit?: ProviderRateLimit | null) => void,
  signal?: AbortSignal
): Promise<ProviderFetchResult> {
  const allRepos: ProviderRepo[] = [];
  let page = 1;

  try {
    while (true) {
      if (signal?.aborted) return { org, repos: allRepos, error: 'Cancelled' };

      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      };
      if (token) headers['Authorization'] = `token ${token}`;

      const response = await fetch(
        `https://api.github.com/orgs/${encodeURIComponent(org)}/repos?per_page=100&page=${page}`,
        { headers, signal }
      );

      const rateLimit = parseRateLimit(response);
      onProgress?.(page, rateLimit);

      if (response.status === 404) return { org, repos: [], error: 'Organization not found' };
      if (response.status === 401) return { org, repos: [], error: 'Authentication expired.' };
      if (response.status === 403) {
        if (rateLimit && rateLimit.remaining === 0) {
          return {
            org,
            repos: allRepos,
            error: `Rate limit exceeded. Resets in ${formatResetTime(rateLimit.resetAt)}.`,
          };
        }
        return { org, repos: [], error: 'Access denied.' };
      }
      if (!response.ok) return { org, repos: [], error: `HTTP ${response.status}` };

      const repos: GitHubApiRepo[] = await response.json();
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

export const githubProvider: Provider = {
  id: 'github',
  label: 'GitHub',
  hostname: 'github.com',
  supportsLogin: false,
  fetchOrgRepos,
};
