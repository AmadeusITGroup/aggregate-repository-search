'use client';

import { useState, useEffect } from 'react';
import { useTheme } from '@/hooks/useTheme';
import { OptionsHeader } from '@/components/options/OptionsHeader';
import { SearchPanel } from '@/components/options/SearchPanel';
import { FileLoaderPanel } from '@/components/options/FileLoaderPanel';
import { ProviderUpdatePanel } from '@/components/options/ProviderUpdatePanel';
import { ManualRepoPanel } from '@/components/options/ManualRepoPanel';
import { StatisticsPanel } from '@/components/options/StatisticsPanel';
import { FavoriteOrgsPanel } from '@/components/options/FavoriteOrgsPanel';
import { BestReposPanel } from '@/components/options/BestReposPanel';
import { PinnedReposPanel } from '@/components/options/PinnedReposPanel';
import { ShortcutPanel } from '@/components/options/ShortcutPanel';
import { UsagePanel } from '@/components/options/UsagePanel';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { PROVIDERS } from '@/lib/providers';

type ViewMode = 'default' | 'search' | 'retrieve';

export default function OptionsPage() {
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<ViewMode>('default');
  const [hasCache, setHasCache] = useState(false);

  useEffect(() => {
    StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE)
      .then(data => setHasCache(Array.isArray(data) && data.length > 0))
      .catch(() => setHasCache(false));
  }, []);

  function handleModeToggle(target: 'search' | 'retrieve') {
    setMode(prev => (prev === target ? 'default' : target));
  }

  function onCacheUpdated() {
    setHasCache(true);
  }

  const showSearch = mode === 'search';
  const showRetrieve = mode === 'retrieve' || (!hasCache && mode === 'default');
  const showDefault = mode === 'default' && hasCache;

  return (
    <div className="min-h-screen p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        <OptionsHeader
          theme={theme}
          onToggleTheme={toggleTheme}
          mode={mode}
          onToggleSearch={() => handleModeToggle('search')}
          onToggleRetrieve={() => handleModeToggle('retrieve')}
          hasCache={hasCache}
        />

        {showSearch && <SearchPanel />}

        {showRetrieve && (
          <>
            <FileLoaderPanel onLoaded={onCacheUpdated} />
            {PROVIDERS.map(provider => (
              <ProviderUpdatePanel
                key={provider.id}
                provider={provider}
                onUpdated={onCacheUpdated}
              />
            ))}
            <ManualRepoPanel onUpdated={onCacheUpdated} />
          </>
        )}

        {showDefault && (
          <>
            <UsagePanel />
            <StatisticsPanel />
            <ShortcutPanel />
            <FavoriteOrgsPanel />
            <PinnedReposPanel />
            <BestReposPanel />
          </>
        )}
      </div>
    </div>
  );
}
