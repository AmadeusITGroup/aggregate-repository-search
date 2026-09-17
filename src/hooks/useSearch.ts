'use client';

import { useState, useCallback, useRef } from 'react';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import { localSearch } from '@/lib/local-search';
import type { SearchSuggestion } from '@/types';

export function useSearch(maxSuggestions = 30) {
  const [results, setResults] = useState<SearchSuggestion[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback(
    (q: string) => {
      setQuery(q);
      if (timerRef.current) clearTimeout(timerRef.current);

      if (!q.trim()) {
        setResults([]);
        return;
      }

      timerRef.current = setTimeout(async () => {
        setLoading(true);
        try {
          if (isExtensionContext()) {
            // Delegate search to the background script (ISO with old popup.ts)
            const response = await browserAPI.runtime.sendMessage({
              type: 'POPUP_SEARCH',
              query: q.trim(),
              maxSuggestions,
            });
            if (response?.suggestions) {
              setResults(response.suggestions.slice(0, maxSuggestions) as SearchSuggestion[]);
            } else {
              setResults([]);
            }
          } else {
            // Dev fallback: no extension runtime available (e.g. `pnpm dev`
            // in a plain browser tab), search directly against StorageManager (IndexedDB).
            setResults(await localSearch(q.trim(), maxSuggestions));
          }
        } catch {
          setResults([]);
        } finally {
          setLoading(false);
        }
      }, 150);
    },
    [maxSuggestions]
  );

  return { results, query, search, loading };
}
