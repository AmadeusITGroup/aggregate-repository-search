import { languageEmoji } from './magnify';
import type { RepositoriesCache } from './repositories-cache';
import type { RankingStrategy } from './ranking-strategy';
import type { RepositoryProp, SearchSuggestion } from '../types';

export function toSuggestion(item: RepositoryProp, pinned: boolean): SearchSuggestion {
  return {
    description: `${languageEmoji(item.language)} ${item.org} \u25CF ${item.name}`,
    content: item.url,
    pinned,
  };
}

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Escapes text for Chrome's omnibox `description`, which is parsed as XML markup. */
export function escapeOmniboxXml(text: string): string {
  return text.replace(/[&<>"']/g, c => XML_ENTITIES[c]);
}

export function getSuggestions(
  text: string,
  rankingStrategy: RankingStrategy,
  repositoriesCache: RepositoriesCache,
  favoriteOrgs: string[],
  pinnedUrls: string[] = [],
  maxSuggestions = 30
): SearchSuggestion[] {
  const parts = text.toLowerCase().trim().split(' ');
  let org = '';
  let language = '';
  let repoName = '';
  let fork: boolean | undefined;
  let archived: boolean | undefined;

  const parseBoolean = (value: string): boolean | undefined => {
    if (value === 'true' || value === 'yes') return true;
    if (value === 'false' || value === 'no') return false;
    return undefined;
  };

  for (const part of parts) {
    if (part.startsWith('org:')) org = part.slice(4);
    else if (part.startsWith('lang:')) language = part.slice(5);
    else if (part.startsWith('fork:')) fork = parseBoolean(part.slice(5));
    else if (part.startsWith('archived:')) archived = parseBoolean(part.slice(9));
    else repoName = part;
  }

  let data: RepositoryProp[];

  if (org && language) {
    data = repositoriesCache.searchByOrgAndRepoNameAndLanguage(org, repoName, language);
  } else if (org) {
    data = repositoriesCache.searchByOrgAndName(org, repoName);
  } else if (language) {
    data = repositoriesCache.searchByLanguageAndName(language, repoName);
  } else if (repoName) {
    data = repositoriesCache.searchByName(repoName);
  } else {
    data = repositoriesCache.get_repositories();
  }

  if (fork !== undefined) {
    data = data.filter(item => (item.fork ?? false) === fork);
  }
  if (archived !== undefined) {
    data = data.filter(item => (item.archived ?? false) === archived);
  }

  const favSet = new Set(favoriteOrgs);
  const pinSet = new Set(pinnedUrls);
  for (const item of data) {
    item.preference = rankingStrategy.get_decayed_ucb(item.url);
    if (item.preference === 0 && favSet.has(item.org)) {
      item.preference = 0.0001;
    }
  }

  // Match quality: exact name = 2, prefix match = 1, substring = 0
  const matchScore = (lowerCaseName: string): number => {
    if (!repoName) return 0;
    if (lowerCaseName === repoName) return 2;
    if (lowerCaseName.startsWith(repoName)) return 1;
    return 0;
  };

  data.sort((a, b) => {
    const ap = pinSet.has(a.url) ? 1 : 0;
    const bp = pinSet.has(b.url) ? 1 : 0;
    if (ap !== bp) return bp - ap;
    if (b.preference !== a.preference) return b.preference - a.preference;
    return matchScore(b.lowerCaseName) - matchScore(a.lowerCaseName);
  });
  data = data.slice(0, maxSuggestions);

  return data.map(item => toSuggestion(item, pinSet.has(item.url)));
}
