import type { Provider, ProviderFetchResult, ProviderRateLimit, ProviderRepo } from './types';

/** Raw shape (subset) of a project object as returned by the GitLab REST API v4. */
interface GitLabApiProject {
  path: string;
  web_url: string;
  archived: boolean;
  forked_from_project: unknown | null;
  namespace: { full_path: string };
}

function toProviderRepo(p: GitLabApiProject): ProviderRepo {
  return {
    name: p.path,
    // GitLab groups can have subgroups; we approximate a project's org to
    // its top-level namespace path (same simplification GitHub org
    // detection already makes from a repo URL's first path segment).
    org: p.namespace.full_path.split('/')[0],
    url: p.web_url,
    // The GitLab projects list endpoint doesn't expose a primary language.
    language: '',
    fork: p.forked_from_project !== null,
    archived: p.archived,
  };
}

/** GitLab exposes rate-limit info as plain integer headers, same shape as GitHub's. */
function parseRateLimit(response: Response): ProviderRateLimit | null {
  const remaining = response.headers.get('ratelimit-remaining');
  const limit = response.headers.get('ratelimit-limit');
  const reset = response.headers.get('ratelimit-reset');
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

      const headers: Record<string, string> = {};
      if (token) headers['PRIVATE-TOKEN'] = token;

      const response = await fetch(
        `https://gitlab.com/api/v4/groups/${encodeURIComponent(org)}/projects?per_page=100&page=${page}&include_subgroups=true`,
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

      const projects: GitLabApiProject[] = await response.json();
      allRepos.push(...projects.map(toProviderRepo));

      // GitLab paginates via the `X-Next-Page` response header rather than
      // an empty final page.
      const nextPage = response.headers.get('x-next-page');
      if (!nextPage) break;
      page = parseInt(nextPage, 10);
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

export const gitlabProvider: Provider = {
  id: 'gitlab',
  label: 'GitLab',
  hostname: 'gitlab.com',
  supportsLogin: false,
  fetchOrgRepos,
};
