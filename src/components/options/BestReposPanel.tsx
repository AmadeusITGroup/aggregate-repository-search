'use client';

import { useState, useCallback } from 'react';
import { RefreshCw, Plus, Minus, Trash2, Download, Upload, Eraser } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { RankingStrategy } from '@/lib/ranking-strategy';
import { RepositoriesCache } from '@/lib/repositories-cache';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';

type RankingEntry = { mean: number; nb_selected: number; ucb: number; lastSelected: number };

function formatDaysAgo(timestamp: number): string {
  const days = Math.floor((Date.now() - timestamp) / (1000 * 60 * 60 * 24));
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

export function BestReposPanel() {
  const [entries, setEntries] = useState<Array<[string, RankingEntry]>>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [rankingRef, setRankingRef] = useState<RankingStrategy | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);
  const [infoModal, setInfoModal] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const ranking = new RankingStrategy();
      ranking.import(await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY));
      setRankingRef(ranking);
      const sorted = Array.from(ranking.get_urls().entries()).sort(
        (a, b) => ranking.get_decayed_ucb(b[0]) - ranking.get_decayed_ucb(a[0])
      );
      setEntries(sorted);
      setLoaded(true);
    } catch {
      setEntries([]);
      setLoaded(true);
    }
    setLoading(false);
  }, []);

  async function syncRanking(ranking: RankingStrategy) {
    await StorageManager.save(STORAGE_KEYS.RANKING_STRATEGY, ranking.export());
    if (isExtensionContext()) {
      browserAPI.runtime
        .sendMessage({
          type: 'UPDATE_RANKING_STRATEGY',
          data: ranking.export(),
        })
        .catch(() => {});
    }
  }

  async function handleAction(url: string, action: 'increase' | 'decrease' | 'remove') {
    const ranking = new RankingStrategy();
    try {
      ranking.import(await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY));
    } catch {
      return;
    }

    if (action === 'remove') {
      setConfirmModal({
        title: 'Remove entry',
        message: `Remove this entry?\n${url}`,
        onConfirm: async () => {
          ranking.remove_url(url);
          await syncRanking(ranking);
          refresh();
          setConfirmModal(null);
        },
      });
      return;
    }

    if (action === 'increase') ranking.increase_weight(url);
    else ranking.decrease_weight(url);
    await syncRanking(ranking);
    refresh();
  }

  async function removeAll() {
    setConfirmModal({
      title: 'Remove all',
      message: 'Are you sure you want to remove all links? This cannot be undone.',
      onConfirm: async () => {
        const ranking = new RankingStrategy();
        await syncRanking(ranking);
        refresh();
        setConfirmModal(null);
      },
    });
  }

  async function cleanEntries() {
    const ranking = new RankingStrategy();
    try {
      ranking.import(await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY));
    } catch {
      return;
    }
    const cache = new RepositoriesCache();
    try {
      cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE));
    } catch {
      /* empty */
    }
    const cleaned = ranking.clean(cache);
    await syncRanking(ranking);
    refresh();
    setInfoModal({
      title: 'Cleaning Complete',
      message: cleaned > 0 ? `${cleaned} outdated entries removed.` : 'No outdated entries found.',
    });
  }

  async function exportData() {
    try {
      const data = await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ars-best-repos.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      /* empty */
    }
  }

  async function importData() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const data = JSON.parse(text);
      const ranking = new RankingStrategy();
      ranking.import(data);
      await syncRanking(ranking);
      refresh();
    };
    input.click();
  }

  const isEmpty = entries.length === 0;
  const hasDecay = (rankingRef?.get_half_life() ?? 0) > 0;

  return (
    <>
      <Card
        title="Best repositories"
        actions={
          <div className="flex items-center gap-1.5">
            {loaded && !isEmpty && (
              <>
                <Button variant="danger" size="sm" onClick={removeAll}>
                  <Trash2 size={12} /> Remove all
                </Button>
                <Button variant="secondary" size="sm" onClick={cleanEntries}>
                  <Eraser size={12} /> Clean
                </Button>
                <Button variant="secondary" size="sm" onClick={exportData}>
                  <Download size={12} /> Export
                </Button>
              </>
            )}
            <Button variant="secondary" size="sm" onClick={importData}>
              <Upload size={12} /> Import
            </Button>
            <Button variant="primary" size="sm" onClick={refresh} disabled={loading}>
              {loading ? <Spinner size="sm" /> : <RefreshCw size={12} />}
              Refresh
            </Button>
          </div>
        }
      >
        {!loaded && (
          <p className="text-sm text-gray-500">Click Refresh to load best repositories.</p>
        )}
        {loaded && isEmpty && <p className="text-sm text-gray-500">No repositories visited yet.</p>}

        {loaded && !isEmpty && (
          <div className="max-h-96 space-y-1 overflow-y-auto">
            {entries.map(([url, data]) => {
              const decayed = rankingRef?.get_decayed_ucb(url) ?? data.ucb;
              const entryDecayed = hasDecay && decayed < data.ucb - 0.00005;
              return (
                <div
                  key={url}
                  className="flex items-center justify-between rounded-md border border-gray-100 px-3 py-1.5 dark:border-gray-700"
                >
                  <div className="min-w-0 flex-1">
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-sm text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {url}
                    </a>
                    {entryDecayed && (
                      <span className="text-xs text-gray-400">
                        Last visited {formatDaysAgo(data.lastSelected)}
                      </span>
                    )}
                  </div>
                  <div className="ml-2 flex shrink-0 items-center gap-1.5">
                    <Badge variant={entryDecayed ? 'warning' : 'primary'}>
                      {decayed.toFixed(4)}
                    </Badge>
                    <button
                      onClick={() => handleAction(url, 'increase')}
                      className="rounded p-1 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/30"
                      title="Increase weight"
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      onClick={() => handleAction(url, 'decrease')}
                      className="rounded p-1 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30"
                      title="Decrease weight"
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      onClick={() => handleAction(url, 'remove')}
                      className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30"
                      title="Remove"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Modal
        open={!!confirmModal}
        onClose={() => setConfirmModal(null)}
        title={confirmModal?.title ?? ''}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmModal?.onConfirm}>
              Confirm
            </Button>
          </>
        }
      >
        <p className="whitespace-pre-line">{confirmModal?.message}</p>
      </Modal>

      <Modal open={!!infoModal} onClose={() => setInfoModal(null)} title={infoModal?.title ?? ''}>
        <p>{infoModal?.message}</p>
      </Modal>
    </>
  );
}
