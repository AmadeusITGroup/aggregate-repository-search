'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { RefreshCw, Plus, X, Zap, ZapOff } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { RepositoriesCache } from '@/lib/repositories-cache';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import type { Provider } from '@/lib/providers/types';
import type { RepositoryProp } from '@/types';

interface ProviderUpdatePanelProps {
  provider: Provider;
  onUpdated: () => void;
}

export function ProviderUpdatePanel({ provider, onUpdated }: ProviderUpdatePanelProps) {
  const [orgs, setOrgs] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [autoSyncOrgs, setAutoSyncOrgs] = useState<Set<string>>(new Set());
  const [addOrgInput, setAddOrgInput] = useState('');
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<Map<string, { status: string; detail?: string }>>(
    new Map()
  );
  const [rateLimitInfo, setRateLimitInfo] = useState('');
  const [modal, setModal] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadOrgs = useCallback(async () => {
    try {
      const cache = await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE);
      const orgSet = new Set<string>();
      for (const repo of cache) {
        try {
          const url = new URL(repo.url);
          if (url.hostname === provider.hostname) {
            const parts = url.pathname.split('/').filter(Boolean);
            if (parts.length >= 1) orgSet.add(parts[0]);
          }
        } catch {
          /* skip */
        }
      }
      setOrgs([...orgSet].sort());
    } catch {
      setOrgs([]);
    }
  }, [provider.hostname]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount
    loadOrgs();
    StorageManager.load(STORAGE_KEYS.AUTO_SYNC_ORGS, {}).then(orgsByProvider =>
      setAutoSyncOrgs(new Set(orgsByProvider[provider.id] ?? []))
    );
  }, [loadOrgs, provider.id]);

  function toggleOrg(org: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(org)) next.delete(org);
      else next.add(org);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(orgs));
  }
  function deselectAll() {
    setSelected(new Set());
  }

  function addOrg() {
    const org = addOrgInput.trim();
    if (!org) return;
    if (!orgs.includes(org)) setOrgs(prev => [...prev, org].sort());
    setSelected(prev => new Set([...prev, org]));
    setAddOrgInput('');
  }

  /**
   * Toggles background auto-sync for the currently selected organizations:
   * enables it for all of them unless they're all already auto-synced, in
   * which case it disables it for all of them. This only remembers the
   * choice (and reschedules the shared auto-sync alarm) — it does not
   * trigger an immediate fetch, which remains the job of "Update selected
   * organizations".
   */
  async function toggleAutoSyncForSelected() {
    const selectedOrgs = [...selected];
    if (selectedOrgs.length === 0) return;
    const allAlreadyAutoSynced = selectedOrgs.every(o => autoSyncOrgs.has(o));

    const next = new Set(autoSyncOrgs);
    if (allAlreadyAutoSynced) {
      for (const org of selectedOrgs) next.delete(org);
    } else {
      for (const org of selectedOrgs) next.add(org);
    }
    setAutoSyncOrgs(next);
    const orgsByProvider = await StorageManager.load(STORAGE_KEYS.AUTO_SYNC_ORGS, {});
    await StorageManager.save(STORAGE_KEYS.AUTO_SYNC_ORGS, {
      ...orgsByProvider,
      [provider.id]: [...next],
    });
    if (isExtensionContext()) {
      browserAPI.runtime.sendMessage({ type: 'RESCHEDULE_AUTO_SYNC' }).catch(() => {});
    }
  }

  async function updateOrgs() {
    const selectedOrgs = [...selected];
    if (selectedOrgs.length === 0) return;

    abortRef.current = new AbortController();
    setUpdating(true);
    setProgress(new Map(selectedOrgs.map(o => [o, { status: 'pending' }])));

    const cache = new RepositoriesCache();
    try {
      cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE));
    } catch {
      /* empty */
    }

    const orgSet = new Set(selectedOrgs);
    const existingRepos = cache.get_repositories().filter(repo => {
      try {
        const url = new URL(repo.url);
        if (url.hostname === provider.hostname)
          return !orgSet.has(url.pathname.split('/').filter(Boolean)[0]);
      } catch {
        /* keep */
      }
      return true;
    });

    let totalFetched = 0;
    let errors = 0;
    const newRepos: RepositoryProp[] = [];

    for (const org of selectedOrgs) {
      if (abortRef.current.signal.aborted) {
        setProgress(prev => {
          const n = new Map(prev);
          n.set(org, { status: 'warning', detail: 'Cancelled' });
          return n;
        });
        break;
      }

      setProgress(prev => {
        const n = new Map(prev);
        n.set(org, { status: 'loading', detail: 'fetching...' });
        return n;
      });

      const result = await provider.fetchOrgRepos(
        org,
        null,
        (page, rateLimit) => {
          setProgress(prev => {
            const n = new Map(prev);
            n.set(org, {
              status: 'loading',
              detail: `page ${page}...`,
            });
            return n;
          });
          if (rateLimit)
            setRateLimitInfo(`API rate limit: ${rateLimit.remaining}/${rateLimit.limit}`);
        },
        abortRef.current.signal
      );

      if (result.error) {
        if (result.error === 'Cancelled') break;
        setProgress(prev => {
          const n = new Map(prev);
          n.set(org, { status: 'error', detail: result.error });
          return n;
        });
        errors++;
      } else {
        const props = result.repos.map(r => ({
          preference: 0,
          name: r.name,
          lowerCaseName: r.name.toLowerCase(),
          org: r.org,
          lowerCaseOrg: r.org.toLowerCase(),
          url: r.url,
          language: r.language,
          fork: r.fork,
          archived: r.archived,
        }));
        newRepos.push(...props);
        totalFetched += result.repos.length;
        setProgress(prev => {
          const n = new Map(prev);
          n.set(org, {
            status: 'success',
            detail: `${result.repos.length} repos`,
          });
          return n;
        });
      }
    }

    if (totalFetched > 0) {
      const allRepos = [...existingRepos, ...newRepos];
      const seen = new Set<string>();
      const deduped = allRepos.filter(r => {
        if (seen.has(r.url)) return false;
        seen.add(r.url);
        return true;
      });

      cache.update(deduped);
      const updatedOrgs = [...new Set(deduped.map(r => r.org))].sort();

      await Promise.all([
        StorageManager.save(STORAGE_KEYS.REPOSITORIES_CACHE, cache.get_repositories()),
        StorageManager.save(STORAGE_KEYS.CACHE_UPDATED_AT, new Date().toISOString()),
        StorageManager.save(STORAGE_KEYS.ORGS, updatedOrgs),
      ]);

      if (isExtensionContext()) {
        browserAPI.runtime
          .sendMessage({
            type: 'UPDATE_REPOSITORIES_CACHE',
            data: cache.get_repositories(),
          })
          .catch(() => {});
      }

      onUpdated();
    }

    setModal({
      title: totalFetched > 0 ? 'Update Completed' : 'Update Failed',
      message:
        totalFetched > 0
          ? `Fetched ${totalFetched} repos from ${selectedOrgs.length - errors} org(s).`
          : 'No repositories found.',
    });

    abortRef.current = null;
    setUpdating(false);
  }

  return (
    <>
      <Card title={`Update from ${provider.label}`}>
        <div className="mb-3 rounded-md bg-blue-50 p-2 text-xs text-blue-800 dark:bg-blue-900/30 dark:text-blue-200">
          <strong>Public organizations only.</strong>
        </div>

        {/* Orgs list */}
        <div className="mb-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{provider.label} Organizations</span>
              {selected.size > 0 && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                  {selected.size} selected
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={addOrgInput}
                onChange={e => setAddOrgInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addOrg()}
                placeholder="Add organization..."
                className="rounded border border-gray-300 px-2 py-1 text-xs dark:border-gray-600 dark:bg-gray-800"
              />
              <Button size="sm" disabled={!addOrgInput.trim()} onClick={addOrg}>
                <Plus size={12} />
              </Button>
              <Button variant="secondary" size="sm" onClick={loadOrgs}>
                <RefreshCw size={12} /> Reload
              </Button>
            </div>
          </div>

          {orgs.length > 0 && (
            <div className="mb-2 flex gap-2">
              <button onClick={selectAll} className="text-xs text-blue-600 hover:underline">
                Select all
              </button>
              <button onClick={deselectAll} className="text-xs text-blue-600 hover:underline">
                Deselect all
              </button>
            </div>
          )}

          <div className="grid max-h-60 grid-cols-3 gap-1 overflow-y-auto">
            {orgs.map(org => (
              <label key={org} className="flex items-center gap-1.5 text-xs" title={org}>
                <input
                  type="checkbox"
                  checked={selected.has(org)}
                  onChange={() => toggleOrg(org)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                />
                {org}
                {autoSyncOrgs.has(org) && (
                  <Zap
                    size={11}
                    className="flex-shrink-0 text-amber-500"
                    aria-label="Auto-sync enabled"
                  >
                    <title>Auto-sync enabled</title>
                  </Zap>
                )}
              </label>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button onClick={updateOrgs} disabled={selected.size === 0 || updating}>
            {updating ? <Spinner size="sm" /> : <RefreshCw size={14} />}
            Update selected organizations
          </Button>
          <Button
            variant="secondary"
            onClick={toggleAutoSyncForSelected}
            disabled={selected.size === 0}
            title="Remember selected organizations for automatic background sync"
          >
            {[...selected].every(o => autoSyncOrgs.has(o)) && selected.size > 0 ? (
              <>
                <ZapOff size={14} /> Disable auto-sync
              </>
            ) : (
              <>
                <Zap size={14} /> Auto-sync selected
              </>
            )}
          </Button>
          {updating && (
            <Button variant="danger" onClick={() => abortRef.current?.abort()}>
              <X size={14} /> Cancel
            </Button>
          )}
        </div>

        {/* Progress */}
        {progress.size > 0 && (
          <div className="mt-3 space-y-1">
            {[...progress.entries()].map(([org, p]) => (
              <div
                key={org}
                className="flex items-center justify-between rounded border border-gray-100 px-2 py-1 text-xs dark:border-gray-700"
              >
                <span>{org}</span>
                <span
                  className={
                    p.status === 'success'
                      ? 'text-green-600'
                      : p.status === 'error'
                        ? 'text-red-600'
                        : p.status === 'warning'
                          ? 'text-amber-600'
                          : p.status === 'loading'
                            ? 'text-blue-600'
                            : 'text-gray-400'
                  }
                >
                  {p.status === 'loading' && <Spinner size="sm" className="mr-1 inline" />}
                  {p.status === 'success' && '\u2713 '}
                  {p.status === 'error' && '\u2717 '}
                  {p.status === 'warning' && '\u26A0 '}
                  {p.detail ?? p.status}
                </span>
              </div>
            ))}
            {rateLimitInfo && <p className="text-xs text-gray-500">{rateLimitInfo}</p>}
          </div>
        )}
      </Card>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.title ?? ''}>
        <p>{modal?.message}</p>
      </Modal>
    </>
  );
}
