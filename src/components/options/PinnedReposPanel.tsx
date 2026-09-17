'use client';

import { useState, useCallback } from 'react';
import { RefreshCw, Pin, Trash2, ArrowDownAZ, CalendarArrowDown } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import type { PinnedRepo } from '@/types';

type SortMode = 'date' | 'alpha';

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function PinnedReposPanel() {
  const [entries, setEntries] = useState<PinnedRepo[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [sort, setSort] = useState<SortMode>('date');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const pinned = await StorageManager.load(STORAGE_KEYS.PINNED_REPOS);
      setEntries(pinned);
    } catch {
      setEntries([]);
    }
    setLoaded(true);
    setLoading(false);
  }, []);

  async function unpin(url: string) {
    if (isExtensionContext()) {
      await browserAPI.runtime.sendMessage({ type: 'TOGGLE_PIN', url });
    } else {
      const pinned = entries.filter(e => e.url !== url);
      await StorageManager.save(STORAGE_KEYS.PINNED_REPOS, pinned);
    }
    refresh();
  }

  const sorted = [...entries].sort((a, b) =>
    sort === 'alpha' ? a.url.localeCompare(b.url) : b.pinnedAt - a.pinnedAt
  );

  return (
    <Card
      title="Pinned repositories"
      actions={
        <div className="flex items-center gap-1.5">
          {loaded && entries.length > 1 && (
            <>
              <Button
                variant={sort === 'date' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setSort('date')}
                title="Sort by date"
              >
                <CalendarArrowDown size={12} />
              </Button>
              <Button
                variant={sort === 'alpha' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setSort('alpha')}
                title="Sort alphabetically"
              >
                <ArrowDownAZ size={12} />
              </Button>
            </>
          )}
          <Button variant="primary" size="sm" onClick={refresh} disabled={loading}>
            {loading ? <Spinner size="sm" /> : <RefreshCw size={12} />}
            Refresh
          </Button>
        </div>
      }
    >
      {!loaded && (
        <p className="text-sm text-gray-500">Click Refresh to load pinned repositories.</p>
      )}
      {loaded && entries.length === 0 && (
        <p className="text-sm text-gray-500">
          No pinned repositories. Pin repositories from the search panel.
        </p>
      )}
      {loaded && entries.length > 0 && (
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {sorted.map(({ url, pinnedAt }) => (
            <div
              key={url}
              className="flex items-center justify-between rounded-md border border-gray-100 px-3 py-1.5 dark:border-gray-700"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Pin size={14} className="shrink-0 fill-blue-500 text-blue-500" />
                <div className="min-w-0">
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-sm text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {url}
                  </a>
                  <span className="text-xs text-gray-400">Pinned {formatDate(pinnedAt)}</span>
                </div>
              </div>
              <button
                onClick={() => unpin(url)}
                className="ml-2 shrink-0 rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30"
                title="Unpin"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
