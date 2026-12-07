'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, AlertCircle, Download, RefreshCw, Trash2, Link2, Info } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import {
  MAX_INFLATED_BYTES,
  parseCompressedBuffer,
  untagLinkedRepos,
} from '@/lib/linked-source-sync';
import {
  DEFAULT_SYNC_INTERVAL_HOURS,
  MAX_DOWNLOAD_BYTES,
  applySyncResult,
  fetchAndSyncSource,
  loadCurrentRepositories,
  persistCache,
  syncAllLinkedSources,
} from '@/lib/sync-linked-sources';
import type { LinkedSource } from '@/types';

interface FileLoaderPanelProps {
  onLoaded: () => void;
}

export function FileLoaderPanel({ onLoaded }: FileLoaderPanelProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [url, setUrl] = useState('');
  const [linkedSources, setLinkedSources] = useState<LinkedSource[]>([]);
  const [refreshingUrl, setRefreshingUrl] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<LinkedSource | null>(null);
  const [syncIntervalHours, setSyncIntervalHours] = useState(DEFAULT_SYNC_INTERVAL_HOURS);
  const [showFormatInfo, setShowFormatInfo] = useState(false);

  const loadLinkedSources = useCallback(async () => {
    const sources = await StorageManager.load(STORAGE_KEYS.LINKED_SOURCES, []);
    setLinkedSources(sources);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount
    loadLinkedSources();
    StorageManager.load(STORAGE_KEYS.AUTO_SYNC_INTERVAL_HOURS, DEFAULT_SYNC_INTERVAL_HOURS).then(
      setSyncIntervalHours
    );
  }, [loadLinkedSources]);

  async function saveLinkedSources(sources: LinkedSource[]) {
    setLinkedSources(sources);
    await StorageManager.save(STORAGE_KEYS.LINKED_SOURCES, sources);
  }

  /** Persists the automatic-sync interval and asks the background script to reschedule its alarm. */
  async function saveSyncIntervalHours(hours: number) {
    const clamped = Math.max(1, Math.round(hours) || DEFAULT_SYNC_INTERVAL_HOURS);
    setSyncIntervalHours(clamped);
    await StorageManager.save(STORAGE_KEYS.AUTO_SYNC_INTERVAL_HOURS, clamped);
    if (isExtensionContext()) {
      browserAPI.runtime.sendMessage({ type: 'RESCHEDULE_AUTO_SYNC' }).catch(() => {});
    }
  }

  async function handleFile(file: File) {
    setStatus('loading');
    setErrorMessage('');
    try {
      const buffer = await file.arrayBuffer();
      const { repoProps, updatedAt } = await parseCompressedBuffer(buffer);
      await persistCache(repoProps, updatedAt);
      setStatus('success');
      onLoaded();
    } catch (error) {
      setStatus('error');
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleUrl() {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;
    setStatus('loading');
    setErrorMessage('');
    try {
      const existingSource = linkedSources.find(s => s.url === trimmedUrl);
      const source: LinkedSource = existingSource ?? { url: trimmedUrl, autoSync: true };
      const result = await fetchAndSyncSource(source);
      const syncedSource = applySyncResult(source, result);
      if (existingSource) {
        await saveLinkedSources(linkedSources.map(s => (s.url === trimmedUrl ? syncedSource : s)));
      } else {
        await saveLinkedSources([...linkedSources, syncedSource]);
      }
      setUrl('');
      setStatus('success');
      onLoaded();
    } catch (error) {
      setStatus('error');
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function refreshSource(source: LinkedSource) {
    setRefreshingUrl(source.url);
    try {
      const result = await fetchAndSyncSource(source);
      await saveLinkedSources(
        linkedSources.map(s => (s.url === source.url ? applySyncResult(s, result) : s))
      );
      onLoaded();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
    setRefreshingUrl(null);
  }

  async function syncAllSources() {
    setSyncingAll(true);
    setErrorMessage('');
    const { updatedSources, errors } = await syncAllLinkedSources(linkedSources, urlBeingSynced =>
      setRefreshingUrl(urlBeingSynced)
    );
    setSyncingAll(false);
    await saveLinkedSources(updatedSources);
    onLoaded();
    if (errors.length > 0) {
      setStatus('error');
      setErrorMessage(errors.join('\n'));
    }
  }

  async function toggleAutoSync(source: LinkedSource) {
    await saveLinkedSources(
      linkedSources.map(s => (s.url === source.url ? { ...s, autoSync: !s.autoSync } : s))
    );
  }

  async function confirmRemoval(deleteRepos: boolean) {
    const source = pendingRemoval;
    if (!source) return;
    setPendingRemoval(null);
    const existing = await loadCurrentRepositories();
    const updated = untagLinkedRepos(existing, source.url, deleteRepos);
    await persistCache(updated);
    await saveLinkedSources(linkedSources.filter(s => s.url !== source.url));
    onLoaded();
  }

  return (
    <Card
      title="Load repositories"
      actions={
        <button
          type="button"
          onClick={() => setShowFormatInfo(show => !show)}
          aria-expanded={showFormatInfo}
          aria-label="File format details"
          title="File format details"
          className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
        >
          <Info size={16} />
        </button>
      }
    >
      {showFormatInfo && (
        <div className="mb-3 space-y-2 rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">
          <p>
            <span className="font-semibold text-gray-700 dark:text-gray-300">
              Repository file (.gz):
            </span>{' '}
            a gzip/deflate-compressed JSON document containing a <code>repositories</code> array and
            an optional <code>updated_at</code> date. Each repository requires <code>org</code>,{' '}
            <code>name</code> and <code>html_url</code>; <code>language</code>, <code>fork</code>{' '}
            and <code>archived</code> are optional and enable the <code>language:</code>,{' '}
            <code>fork:</code> and <code>archived:</code> search filters. Any other field (e.g.{' '}
            <code>private</code>) is accepted but ignored:
          </p>
          <pre className="overflow-x-auto rounded bg-gray-100 p-2 font-mono dark:bg-gray-800">
            {`{
  "repositories": [
    {
      "org": "octocat",
      "name": "Hello-World",
      "html_url": "https://github.com/octocat/Hello-World",
      "language": "JavaScript",
      "private": false,
      "fork": false,
      "archived": false
    }
  ],
  "updated_at": "2024-01-01T00:00:00.000Z"
}`}
          </pre>
          <p>
            <span className="font-semibold text-gray-700 dark:text-gray-300">Link (URL):</span>{' '}
            point directly at a compressed file in the format above, or at a small (uncompressed)
            manifest referencing it on the same origin &mdash; this avoids re-downloading the
            tarball when it hasn&apos;t changed. Downloads are limited to{' '}
            {MAX_DOWNLOAD_BYTES / 1024 / 1024} MB ({MAX_INFLATED_BYTES / 1024 / 1024} MB
            decompressed):
          </p>
          <pre className="overflow-x-auto rounded bg-gray-100 p-2 font-mono dark:bg-gray-800">
            {`{
  "tarball_url": "https://example.com/repositories.gz",
  "version": "42",
  "updated_at": "2024-01-01T00:00:00.000Z"
}`}
          </pre>
        </div>
      )}
      <div className="flex items-center gap-4">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Repository file (.gz)
        </label>
        <input
          type="file"
          accept=".gz"
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
          className="text-sm file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-blue-900/30 dark:file:text-blue-300"
        />
        <div className="flex items-center gap-1.5">
          {status === 'loading' && <Spinner size="sm" />}
          {status === 'success' && <CheckCircle size={18} className="text-green-500" />}
          {status === 'error' && <AlertCircle size={18} className="text-red-500" />}
          {status === 'success' && <span className="text-sm text-green-600">Loaded</span>}
          {status === 'error' && (
            <span className="text-sm text-red-600" title={errorMessage}>
              Error loading file{errorMessage ? `: ${errorMessage}` : ''}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Or load from a link
        </label>
        <input
          type="url"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleUrl()}
          placeholder="https://example.com/latest.json or repositories.json.gz"
          className="flex-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
        />
        <Button
          onClick={handleUrl}
          disabled={!url.trim() || status === 'loading'}
          className="flex items-center gap-1.5"
        >
          <Download size={14} />
          Load
        </Button>
      </div>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        Linked sources stay synced: reloading (or refreshing below) adds new repositories and, with
        auto-sync on, removes ones no longer present. Point a link at a small manifest (
        <code className="font-mono">{'{ version, tarball_url }'}</code>) instead of the tarball
        directly to skip re-downloading it whenever the version hasn&apos;t changed.
      </p>

      <label className="mt-2 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        Automatically sync linked sources and auto-sync-enabled organizations every
        <input
          type="number"
          min={1}
          value={syncIntervalHours}
          onChange={e => saveSyncIntervalHours(Number(e.target.value))}
          className="w-16 rounded-md border border-gray-300 bg-white px-1.5 py-0.5 text-xs dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
        />
        hours (default {DEFAULT_SYNC_INTERVAL_HOURS}), including in the background and on browser
        startup.
      </label>

      {linkedSources.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Linked sources ({linkedSources.length})
            </h3>
            <Button
              variant="secondary"
              size="sm"
              onClick={syncAllSources}
              disabled={syncingAll || refreshingUrl !== null}
              className="flex items-center gap-1.5"
              title="Sync all linked sources"
            >
              {syncingAll ? <Spinner size="sm" /> : <RefreshCw size={12} />}
              Sync all
            </Button>
          </div>
          {linkedSources.map(source => (
            <div
              key={source.url}
              className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-800"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link2 size={14} className="flex-shrink-0 text-gray-400" />
                  <span
                    className="truncate font-mono text-xs text-gray-700 dark:text-gray-300"
                    title={source.url}
                  >
                    {source.url}
                  </span>
                </div>
                <span className="pl-[18px] text-[11px] text-gray-400 dark:text-gray-500">
                  {source.lastSyncedAt
                    ? `Last synced: ${new Date(source.lastSyncedAt).toLocaleString()}`
                    : 'Never synced'}
                  {source.lastVersion ? ` · version ${source.lastVersion}` : ''}
                </span>
              </div>
              <div className="flex flex-shrink-0 items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400">
                  <input
                    type="checkbox"
                    checked={source.autoSync}
                    onChange={() => toggleAutoSync(source)}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                  />
                  Auto-sync
                </label>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => refreshSource(source)}
                  disabled={refreshingUrl === source.url || syncingAll}
                  title="Refresh this link"
                >
                  {refreshingUrl === source.url ? <Spinner size="sm" /> : <RefreshCw size={12} />}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setPendingRemoval(source)}
                  disabled={syncingAll}
                  title="Remove this link"
                >
                  <Trash2 size={12} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={!!pendingRemoval}
        onClose={() => setPendingRemoval(null)}
        title="Remove linked source"
        actions={
          <>
            <Button variant="secondary" onClick={() => confirmRemoval(false)}>
              Keep repositories
            </Button>
            <Button variant="danger" onClick={() => confirmRemoval(true)}>
              Delete repositories
            </Button>
          </>
        }
      >
        <p>
          Stop tracking <span className="font-mono text-xs">{pendingRemoval?.url}</span>.
          Repositories only referenced by this link can be kept in the cache or deleted along with
          the link.
        </p>
      </Modal>
    </Card>
  );
}
