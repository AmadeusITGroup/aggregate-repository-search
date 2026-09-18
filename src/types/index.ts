import type { ProviderId } from '../lib/providers/types';

export interface RepositoryProp {
  name: string;
  lowerCaseName: string;
  org: string;
  lowerCaseOrg: string;
  url: string;
  language: string;
  preference: number;
  /** Whether this repository is a fork. Known for repos synced from a provider (GitHub, GitLab, Codeberg) or when present in an imported/linked tarball. */
  fork?: boolean;
  /** Whether this repository is archived. Known for repos synced from a provider (GitHub, GitLab, Codeberg) or when present in an imported/linked tarball. */
  archived?: boolean;
  /**
   * URLs of the linked tarball sources that reference this repository. Only
   * present for repositories loaded from a synced link (see
   * `FileLoaderPanel`); a repo can be tagged by several links at once when
   * the same repository is listed in multiple tarballs (auto-merge). Repos
   * with no tag (manual, provider sync, or plain file upload) are never
   * removed by link sync/removal logic.
   */
  sourceUrls?: string[];
}

/** A remembered tarball link that can be refreshed to keep repos in sync. */
export interface LinkedSource {
  url: string;
  /**
   * When true (default), refreshing this link removes repos that dropped
   * out of the tarball (in addition to adding new ones). When false,
   * refreshing only adds/merges repos and never removes any.
   */
  autoSync: boolean;
  /** ISO timestamp of the last successful sync of this link, if any. */
  lastSyncedAt?: string;
  /**
   * Opaque `version` string from the last manifest (`latest.json`-style
   * metadata) seen at this link, if any. Used to skip re-downloading and
   * re-parsing the (potentially large) tarball when the manifest reports
   * the same version again. Not set when `url` points directly at a
   * tarball rather than a manifest.
   */
  lastVersion?: string;
}

export interface SerializedRankingStrategyProp {
  c: number;
  urls: Record<string, { mean: number; nb_selected: number; ucb: number; lastSelected?: number }>;
  total: number;
  halfLifeDays?: number;
}

export interface PinnedRepo {
  url: string;
  pinnedAt: number;
}

export interface StorageSchema {
  repositoriesCache: RepositoryProp[];
  ranking_strategy: SerializedRankingStrategyProp;
  favorite_orgs: string[];
  pinned_repos: PinnedRepo[];
  orgs: string[];
  cache_updated_at: string;
  keyboard_shortcut_enabled: boolean;
  'theme-preference': string;
  linked_sources: LinkedSource[];
  /** Hours between automatic background syncs (default 168 = 1 week). Covers
   * both refreshing linked sources and re-fetching auto-sync-enabled
   * organizations for every provider (`auto_sync_orgs`). */
  auto_sync_interval_hours: number;
  /** Organizations to keep synced automatically in the background, keyed by provider id. */
  auto_sync_orgs: Partial<Record<ProviderId, string[]>>;
}

export interface SearchSuggestion {
  description: string;
  content: string;
  pinned?: boolean;
}

export interface ParsedSuggestion {
  emoji: string;
  org: string;
  name: string;
  url: string;
}
