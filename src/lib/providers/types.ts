/** Identifiers for every supported repository-hosting provider. */
export type ProviderId = 'github' | 'gitlab' | 'codeberg';

/** A repository as normalized from any provider's API response shape. */
export interface ProviderRepo {
  name: string;
  org: string;
  url: string;
  /** Primary language, lowercase-normalized upstream is NOT assumed here; empty string when unknown. */
  language: string;
  fork: boolean;
  archived: boolean;
}

/** Normalized rate-limit info, when the provider's response exposes one. */
export interface ProviderRateLimit {
  remaining: number;
  limit: number;
  resetAt: Date;
}

export interface ProviderFetchResult {
  org: string;
  repos: ProviderRepo[];
  error?: string;
}

/**
 * A repository-hosting provider (GitHub, GitLab, Codeberg, ...). Each
 * provider module exports one of these, registered in `./index.ts`, so the
 * UI (`ProviderUpdatePanel`) and the background auto-sync loop can treat
 * every provider identically.
 */
export interface Provider {
  id: ProviderId;
  /** Display name, e.g. "GitHub". */
  label: string;
  /** Hostname of repository URLs from this provider (e.g. "github.com"), used to detect which cached repos belong to it. */
  hostname: string;
  /**
   * Whether this provider has an interactive login flow. Currently always
   * `false` — GitHub's OAuth login was removed for security reasons (an
   * extension cannot keep an OAuth client secret confidential).
   */
  supportsLogin: boolean;
  /**
   * Fetches every repository belonging to `org` (paginating as needed).
   * `token` may be `null` for public/unauthenticated access. `onProgress`
   * reports each page fetched (and any rate-limit info found); `signal`
   * allows cancelling an in-flight fetch.
   */
  fetchOrgRepos(
    org: string,
    token: string | null,
    onProgress?: (page: number, rateLimit?: ProviderRateLimit | null) => void,
    signal?: AbortSignal
  ): Promise<ProviderFetchResult>;
}
