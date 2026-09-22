'use client';

import { useRef, useEffect } from 'react';
import { Search, X, Copy, ExternalLink, Pin } from 'lucide-react';
import { clsx } from 'clsx';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { useSearch } from '@/hooks/useSearch';
import { useKeyboardNav } from '@/hooks/useKeyboardNav';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import { isSafeRepoUrl } from '@/lib/url-safety';

function parseSuggestion(desc: string) {
  const parts = desc.split(' \u25CF ');
  if (parts.length === 2) {
    const prefix = parts[0];
    const spaceIdx = prefix.indexOf(' ');
    return {
      emoji: spaceIdx !== -1 ? prefix.substring(0, spaceIdx) : '',
      org: spaceIdx !== -1 ? prefix.substring(spaceIdx + 1) : prefix,
      name: parts[1],
    };
  }
  return { emoji: '', org: '', name: desc };
}

function extractPrefixValue(query: string, prefix: string): string {
  const part = query
    .toLowerCase()
    .split(' ')
    .find(p => p.startsWith(prefix));
  return part ? part.slice(prefix.length) : '';
}

function highlightTerms(text: string, terms: string[], colorClass: string) {
  const cleanTerms = terms.filter(t => t !== '');
  if (cleanTerms.length === 0) return text;

  const pattern = cleanTerms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const regex = new RegExp(`(${pattern})`, 'gi');
  const splitParts = text.split(regex);

  return splitParts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className={clsx('rounded px-0.5', colorClass)}>
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function highlightName(text: string, query: string) {
  const terms = query
    .toLowerCase()
    .split(' ')
    .filter(p => !p.startsWith('org:') && !p.startsWith('lang:') && p !== '');
  return highlightTerms(text, terms, 'bg-amber-200/80 dark:bg-amber-400/30');
}

function highlightOrg(text: string, query: string) {
  const orgTerm = extractPrefixValue(query, 'org:');
  return highlightTerms(text, orgTerm ? [orgTerm] : [], 'bg-sky-400/90 dark:bg-sky-400/50');
}

export function SearchPanel() {
  const { results, query, search, loading } = useSearch(500);
  const { activeIndex, handleKeyDown, reset } = useKeyboardNav(results.length);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function copyUrl(url: string) {
    await navigator.clipboard.writeText(url);
  }

  async function togglePin(url: string) {
    if (isExtensionContext()) {
      await browserAPI.runtime.sendMessage({ type: 'TOGGLE_PIN', url });
      search(query);
    }
  }

  function handleKeyDownWithEnter(e: React.KeyboardEvent) {
    handleKeyDown(e);
    if (e.key === 'Enter' && activeIndex >= 0 && activeIndex < results.length) {
      e.preventDefault();
      const url = results[activeIndex].content;
      if (isSafeRepoUrl(url)) window.open(url, '_blank');
    }
  }

  return (
    <Card title="Search" className="space-y-3">
      <div className="mx-auto max-w-2xl">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => {
              search(e.target.value);
              reset();
            }}
            onKeyDown={handleKeyDownWithEnter}
            placeholder="Search repositories... (e.g., 'repo-name', 'org:github repo-name', 'lang:typescript repo-name')"
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-10 pr-10 text-sm
              placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500
              dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
            autoComplete="off"
          />
          {query && (
            <button
              onClick={() => {
                search('');
                reset();
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {query && !loading && results.length > 0 && (
        <p className="text-center text-xs text-gray-500">
          {results.length} result{results.length > 1 ? 's' : ''} found
        </p>
      )}

      {loading && (
        <div className="flex justify-center py-4">
          <Spinner size="sm" />
        </div>
      )}

      {query && !loading && results.length === 0 && (
        <p className="py-4 text-center text-sm text-gray-500">
          No repositories found matching your search criteria.
        </p>
      )}

      {results.length > 0 && (
        <div className="space-y-1">
          {results.map((r, i) => {
            const { emoji, org, name } = parseSuggestion(r.description);
            return (
              <div
                key={r.content}
                className={clsx(
                  'group flex items-start justify-between rounded-lg border px-3 py-2 transition-colors cursor-pointer',
                  i === activeIndex
                    ? 'border-blue-300 bg-blue-50 dark:border-blue-700 dark:bg-blue-900/30'
                    : 'border-transparent hover:bg-gray-50 dark:hover:bg-gray-800/50'
                )}
                onClick={() => isSafeRepoUrl(r.content) && window.open(r.content, '_blank')}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {emoji && <span className="text-sm">{emoji}</span>}
                    <span className="text-xs text-gray-500">{highlightOrg(org, query)}</span>
                    <span className="text-gray-400">/</span>
                    <span className="text-sm font-semibold">{highlightName(name, query)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-gray-400">{r.content}</p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                  {r.pinned && <Pin size={14} className="fill-blue-500 text-blue-500" />}
                  <Badge>#{i + 1}</Badge>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      togglePin(r.content);
                    }}
                    className={clsx(
                      'rounded p-1',
                      r.pinned
                        ? 'text-blue-500 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                        : 'text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                    )}
                    title={r.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin size={14} className={r.pinned ? 'fill-current' : ''} />
                  </button>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      copyUrl(r.content);
                    }}
                    className="rounded p-1 text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    title="Copy URL"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      if (isSafeRepoUrl(r.content)) window.open(r.content, '_blank');
                    }}
                    className="rounded p-1 text-blue-500 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                    title="Open"
                  >
                    <ExternalLink size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
