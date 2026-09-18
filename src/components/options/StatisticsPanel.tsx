'use client';

import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Download, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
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
  const [exporting, setExporting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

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

  /** Exports the full repositories cache as a `.gz` file in the same format accepted by the "Load repositories" file import. */
  async function exportCache() {
    setExporting(true);
    try {
      const cache = new RepositoriesCache();
      cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE));
      const payload = {
        repositories: cache.get_repositories().map(repo => ({
          org: repo.org,
          name: repo.name,
          html_url: repo.url,
          language: repo.language,
          ...(repo.fork !== undefined ? { fork: repo.fork } : {}),
          ...(repo.archived !== undefined ? { archived: repo.archived } : {}),
        })),
        updated_at:
          (await StorageManager.load(STORAGE_KEYS.CACHE_UPDATED_AT, '')) ||
          new Date().toISOString(),
      };
      const pako = await import('pako');
      const compressed = pako.deflate(JSON.stringify(payload));
      const blob = new Blob([compressed], { type: 'application/gzip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'repositories.gz';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      /* empty cache */
    }
    setExporting(false);
  }

  /** Wipes every piece of data the extension stores, then reloads the page so all panels reflect the now-empty state. */
  async function resetAllData() {
    setResetting(true);
    try {
      await StorageManager.clearAll();
      globalThis.location.reload();
    } catch {
      setResetting(false);
    }
  }

  return (
    <Card
      title="Cache statistics"
      actions={
        <div className="flex items-center gap-2">
          {updatedAt && (
            <span className="text-xs italic text-gray-500">Last updated: {updatedAt}</span>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={exportCache}
            disabled={exporting || repos === 0}
          >
            {exporting ? <Spinner size="sm" /> : <Download size={14} />}
            Export
          </Button>
          <Button variant="primary" size="sm" onClick={refresh} disabled={loading}>
            {loading ? <Spinner size="sm" /> : <RefreshCw size={14} />}
            Refresh
          </Button>
          <Button
            variant="outlineDanger"
            size="sm"
            onClick={() => setShowResetConfirm(true)}
            disabled={resetting}
          >
            {resetting ? <Spinner size="sm" /> : <Trash2 size={14} />}
            Reset all data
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

      <Modal
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        title="Reset all data"
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowResetConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setShowResetConfirm(false);
                resetAllData();
              }}
            >
              Reset everything
            </Button>
          </>
        }
      >
        <p>
          This permanently deletes <strong>all</strong> data stored by the extension: the
          repositories cache, linked sources, provider sync settings, favorite organizations, pinned
          repos, best repositories ranking, and preferences. This cannot be undone.
        </p>
      </Modal>
    </Card>
  );
}
