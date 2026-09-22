'use client';

import { PopupHeader } from '@/components/popup/PopupHeader';
import { PopupSearch } from '@/components/popup/PopupSearch';
import { PopupResults } from '@/components/popup/PopupResults';
import { useTheme } from '@/hooks/useTheme';
import { useSearch } from '@/hooks/useSearch';
import { useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useEffect, useRef, useState, useCallback } from 'react';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import { isSafeRepoUrl } from '@/lib/url-safety';
import {
  localFilterOptions,
  localPinnedSuggestions,
  localRecordSelection,
  localRepoCount,
  localReorderPinned,
  localTogglePin,
} from '@/lib/local-search';
import { useRouter } from 'next/navigation';
import type { SearchSuggestion } from '@/types';

export default function PopupPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { results, query, search, loading } = useSearch(30);
  const [repoCount, setRepoCount] = useState(0);
  const [lastUpdate, setLastUpdate] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [langFilter, setLangFilter] = useState('');
  const [orgs, setOrgs] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [pinnedSuggestions, setPinnedSuggestions] = useState<SearchSuggestion[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadPinnedSuggestions = useCallback(() => {
    if (isExtensionContext()) {
      browserAPI.runtime
        .sendMessage({ type: 'GET_PINNED_SUGGESTIONS' })
        .then((r: { suggestions?: SearchSuggestion[] }) => {
          if (r?.suggestions) setPinnedSuggestions(r.suggestions);
        })
        .catch(() => {});
    } else {
      // Dev fallback: no extension runtime, read via StorageManager (IndexedDB).
      localPinnedSuggestions().then(setPinnedSuggestions);
    }
  }, []);

  useEffect(() => {
    if (isExtensionContext()) {
      browserAPI.runtime
        .sendMessage({ type: 'GET_REPO_COUNT' })
        .then((r: { count?: number }) => {
          if (r?.count) setRepoCount(r.count);
        })
        .catch(() => {});

      browserAPI.runtime
        .sendMessage({ type: 'GET_FILTER_OPTIONS' })
        .then((r: { orgs?: string[]; languages?: string[] }) => {
          if (r?.orgs) setOrgs(r.orgs);
          if (r?.languages) setLanguages(r.languages);
        })
        .catch(() => {});
    } else {
      // Dev fallback: no extension runtime, read via StorageManager (IndexedDB).
      localRepoCount().then(setRepoCount);
      localFilterOptions().then(({ orgs, languages }) => {
        setOrgs(orgs);
        setLanguages(languages);
      });
    }

    loadPinnedSuggestions();

    StorageManager.load(STORAGE_KEYS.CACHE_UPDATED_AT)
      .then(setLastUpdate)
      .catch(() => {});
    inputRef.current?.focus();
  }, [loadPinnedSuggestions]);

  async function handleTogglePin(url: string) {
    if (isExtensionContext()) {
      await browserAPI.runtime.sendMessage({ type: 'TOGGLE_PIN', url });
    } else {
      await localTogglePin(url);
    }
    loadPinnedSuggestions();
    if (query) search(query);
  }

  async function handleReorderPinned(orderedUrls: string[]) {
    setPinnedSuggestions(prev =>
      orderedUrls
        .map(url => prev.find(s => s.content === url))
        .filter((s): s is SearchSuggestion => !!s)
    );
    if (isExtensionContext()) {
      await browserAPI.runtime.sendMessage({ type: 'REORDER_PINNED_REPOS', urls: orderedUrls });
    } else {
      await localReorderPinned(orderedUrls);
    }
  }

  function buildQuery(org: string, lang: string, text: string): string {
    const parts: string[] = [];
    if (org) parts.push(`org:${org}`);
    if (lang) parts.push(`lang:${lang}`);
    if (text) parts.push(text);
    return parts.join(' ');
  }

  function handleInputChange(value: string) {
    search(value);
    reset();
  }

  function handleOrgChange(value: string) {
    setOrgFilter(value);
    const plainText = query
      .split(' ')
      .filter(p => !p.startsWith('org:') && !p.startsWith('lang:'))
      .join(' ');
    const q = buildQuery(value, langFilter, plainText);
    search(q);
  }

  function handleLangChange(value: string) {
    setLangFilter(value);
    const plainText = query
      .split(' ')
      .filter(p => !p.startsWith('org:') && !p.startsWith('lang:'))
      .join(' ');
    const q = buildQuery(orgFilter, value, plainText);
    search(q);
  }

  function handleSelect(url: string) {
    if (!isSafeRepoUrl(url)) return;
    if (isExtensionContext()) {
      browserAPI.runtime.sendMessage({ type: 'POPUP_SELECT', url });
      browserAPI.tabs.update({ url });
      window.close();
    } else {
      localRecordSelection(url);
      window.open(url, '_blank');
    }
  }

  function handleSelectNewTab(url: string) {
    if (!isSafeRepoUrl(url)) return;
    if (isExtensionContext()) {
      browserAPI.runtime.sendMessage({ type: 'POPUP_SELECT', url });
      browserAPI.tabs.create({ url, active: false });
    } else {
      localRecordSelection(url);
      window.open(url, '_blank');
    }
  }

  function openOptions() {
    if (isExtensionContext()) {
      browserAPI.runtime.openOptionsPage();
      window.close();
    } else {
      // Dev fallback: navigate to the options page route directly.
      router.push('/options');
    }
  }

  const displayResults = query ? results : pinnedSuggestions;
  const { activeIndex, handleKeyDown, reset } = useKeyboardNav(displayResults.length);

  function handleKeyDownWithEnter(e: React.KeyboardEvent) {
    handleKeyDown(e);
    if (e.key === 'Enter' && displayResults.length > 0) {
      e.preventDefault();
      const index = activeIndex >= 0 ? activeIndex : 0;
      handleSelect(displayResults[index].content);
    }
  }

  return (
    <div className="w-[420px] max-h-[500px] overflow-hidden" onKeyDown={handleKeyDownWithEnter}>
      <PopupHeader theme={theme} onToggleTheme={toggleTheme} onOpenOptions={openOptions} />

      <PopupSearch
        ref={inputRef}
        query={query}
        onQueryChange={handleInputChange}
        orgFilter={orgFilter}
        langFilter={langFilter}
        orgs={orgs}
        languages={languages}
        onOrgChange={handleOrgChange}
        onLangChange={handleLangChange}
      />

      <div className="px-3 py-1 text-xs text-gray-500 dark:text-gray-400">
        <span data-repo-count>{repoCount.toLocaleString()}</span> repositories
        {lastUpdate && <span data-last-update> &middot; Last update: {lastUpdate}</span>}
        {!lastUpdate && <span data-last-update></span>}
      </div>

      <div data-results="" className="max-h-[370px] overflow-y-auto px-1 pb-1">
        <PopupResults
          results={displayResults}
          query={query}
          activeIndex={activeIndex}
          loading={loading}
          onSelect={handleSelect}
          onMiddleClick={handleSelectNewTab}
          onTogglePin={handleTogglePin}
          reorderable={!query}
          onReorder={handleReorderPinned}
        />
      </div>
    </div>
  );
}
