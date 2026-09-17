'use client';

import { useState, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { RepositoriesCache } from '@/lib/repositories-cache';

export function StatisticsPanel() {
  const [repos, setRepos] = useState(0);
  const [orgs, setOrgs] = useState(0);
  const [domains, setDomains] = useState<string[]>([]);
  const [updatedAt, setUpdatedAt] = useState('');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const cache = new RepositoriesCache();
      cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE));
      setRepos(cache.length());
      setOrgs(cache.get_number_of_orgs());
      setDomains(cache.get_list_of_domain());
      try {
        setUpdatedAt(await StorageManager.load(STORAGE_KEYS.CACHE_UPDATED_AT));
      } catch {
        /* no date */
      }
    } catch {
      /* empty cache */
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount
    refresh();
  }, [refresh]);

  return (
    <Card
      title="Cache statistics"
      actions={
        <div className="flex items-center gap-2">
          {updatedAt && (
            <span className="text-xs italic text-gray-500">Last updated: {updatedAt}</span>
          )}
          <Button variant="primary" size="sm" onClick={refresh} disabled={loading}>
            {loading ? <Spinner size="sm" /> : <RefreshCw size={14} />}
            Refresh
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-3 text-center">
        <div>
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">Repositories</div>
          <div className="mt-1 text-xl font-bold">{repos.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">Organizations</div>
          <div className="mt-1 text-xl font-bold">{orgs.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">Domains</div>
          <div className="mt-1 text-sm font-medium">
            {domains.length > 0 ? domains.join(', ') : '-'}
          </div>
        </div>
      </div>
    </Card>
  );
}
