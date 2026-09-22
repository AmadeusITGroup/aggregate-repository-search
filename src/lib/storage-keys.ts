import type { StorageSchema } from '../types';

export const STORAGE_KEYS = {
  REPOSITORIES_CACHE: 'repositoriesCache',
  RANKING_STRATEGY: 'ranking_strategy',
  FAVORITE_ORGS: 'favorite_orgs',
  PINNED_REPOS: 'pinned_repos',
  ORGS: 'orgs',
  CACHE_UPDATED_AT: 'cache_updated_at',
  KEYBOARD_SHORTCUT_ENABLED: 'keyboard_shortcut_enabled',
  THEME_PREFERENCE: 'theme-preference',
  LINKED_SOURCES: 'linked_sources',
  AUTO_SYNC_INTERVAL_HOURS: 'auto_sync_interval_hours',
  AUTO_SYNC_ORGS: 'auto_sync_orgs',
} as const satisfies Record<string, keyof StorageSchema>;
