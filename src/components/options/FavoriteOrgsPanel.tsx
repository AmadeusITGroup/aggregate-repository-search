'use client';

import { useState, useEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';

export function FavoriteOrgsPanel() {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    StorageManager.load(STORAGE_KEYS.FAVORITE_ORGS, [])
      .then(setFavorites)
      .catch(() => {});
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  async function searchOrgs(q: string) {
    setSearchQuery(q);
    if (q.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    try {
      const allOrgs: string[] = await StorageManager.load(STORAGE_KEYS.ORGS, []);
      const filtered = allOrgs
        .filter(o => o.toLowerCase().includes(q.toLowerCase()) && !favorites.includes(o))
        .slice(0, 10);
      setSuggestions(filtered);
      setShowSuggestions(filtered.length > 0);
    } catch {
      setSuggestions([]);
    }
  }

  async function addOrg(org: string) {
    if (favorites.includes(org)) return;
    const updated = [...favorites, org].sort();
    setFavorites(updated);
    setSearchQuery('');
    setShowSuggestions(false);
    await StorageManager.save(STORAGE_KEYS.FAVORITE_ORGS, updated);
    if (isExtensionContext()) {
      browserAPI.runtime
        .sendMessage({ type: 'UPDATE_FAVORITE_ORGS', data: updated })
        .catch(() => {});
    }
  }

  async function removeOrg(org: string) {
    const updated = favorites.filter(o => o !== org);
    setFavorites(updated);
    await StorageManager.save(STORAGE_KEYS.FAVORITE_ORGS, updated);
    if (isExtensionContext()) {
      browserAPI.runtime
        .sendMessage({ type: 'UPDATE_FAVORITE_ORGS', data: updated })
        .catch(() => {});
    }
  }

  return (
    <Card title="Favorite organizations">
      <div className="mb-3 flex items-center gap-2" ref={wrapperRef}>
        <div className="relative flex-1">
          <input
            type="text"
            value={searchQuery}
            onChange={e => searchOrgs(e.target.value)}
            placeholder="Search organization..."
            className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm
              focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500
              dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
            autoComplete="off"
          />
          {showSuggestions && (
            <div className="absolute z-10 mt-1 w-full rounded-md border border-gray-200 bg-white shadow-lg dark:border-gray-600 dark:bg-gray-800">
              {suggestions.map(s => (
                <div
                  key={s}
                  onClick={() => {
                    setSearchQuery(s);
                    setShowSuggestions(false);
                  }}
                  className="cursor-pointer px-3 py-1.5 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/30"
                >
                  {s}
                </div>
              ))}
            </div>
          )}
        </div>
        <Button size="sm" disabled={!searchQuery.trim()} onClick={() => addOrg(searchQuery.trim())}>
          <Plus size={14} /> Add
        </Button>
      </div>

      {favorites.length === 0 ? (
        <p className="text-sm text-gray-500">No favorite organizations yet.</p>
      ) : (
        <div className="space-y-1">
          {favorites.map(org => (
            <div
              key={org}
              className="flex items-center justify-between rounded-md border border-gray-100 px-3 py-1.5 dark:border-gray-700"
            >
              <span className="text-sm font-medium">{org}</span>
              <button
                onClick={() => removeOrg(org)}
                className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"
                title="Remove from favorites"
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
