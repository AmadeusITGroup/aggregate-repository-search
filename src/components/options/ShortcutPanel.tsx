'use client';

import { useState, useEffect } from 'react';
import { Timer } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { RankingStrategy } from '@/lib/ranking-strategy';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';

export function ShortcutPanel() {
  const [enabled, setEnabled] = useState(true);
  const [shortcut, setShortcut] = useState('Ctrl+Shift+F');
  const [halfLife, setHalfLife] = useState(0);

  useEffect(() => {
    StorageManager.load(STORAGE_KEYS.KEYBOARD_SHORTCUT_ENABLED)
      .then(v => setEnabled(v !== false))
      .catch(() => setEnabled(true));

    StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY)
      .then(data => {
        const rs = new RankingStrategy();
        rs.import(data);
        setHalfLife(rs.get_half_life());
      })
      .catch(() => {});

    if (isExtensionContext()) {
      browserAPI.commands
        .getAll()
        .then((cmds: Array<{ name: string; shortcut?: string }>) => {
          const cmd = cmds.find(c => c.name === 'open-popup');
          if (cmd?.shortcut) setShortcut(cmd.shortcut);
        })
        .catch(() => {});
    }
  }, []);

  async function toggle() {
    const next = !enabled;
    setEnabled(next);
    await StorageManager.save(STORAGE_KEYS.KEYBOARD_SHORTCUT_ENABLED, next);
  }

  async function handleHalfLifeChange(days: number) {
    const value = Math.max(0, Math.floor(days));
    setHalfLife(value);
    try {
      const rs = new RankingStrategy();
      rs.import(await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY));
      rs.set_half_life(value);
      await StorageManager.save(STORAGE_KEYS.RANKING_STRATEGY, rs.export());
      if (isExtensionContext()) {
        browserAPI.runtime
          .sendMessage({ type: 'UPDATE_RANKING_STRATEGY', data: rs.export() })
          .catch(() => {});
      }
    } catch {
      /* no ranking data yet */
    }
  }

  function openShortcutSettings() {
    if (isExtensionContext()) {
      const isFirefox = typeof globalThis !== 'undefined' && 'browser' in globalThis;
      browserAPI.tabs.create({
        url: isFirefox ? 'about:addons' : 'chrome://extensions/shortcuts',
      });
    }
  }

  return (
    <Card title="Options">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              onChange={toggle}
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            Enable keyboard shortcut
          </label>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Current shortcut:{' '}
            <kbd className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs dark:bg-gray-700">
              {shortcut}
            </kbd>
          </span>
          <button
            onClick={openShortcutSettings}
            className="text-xs text-blue-600 hover:underline dark:text-blue-400"
          >
            Change shortcut
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Timer size={16} className="shrink-0 text-gray-500" />
          <label className="text-sm text-gray-700 dark:text-gray-300">
            Ranking decay half-life
          </label>
          <input
            type="number"
            min={0}
            max={365}
            value={halfLife}
            onChange={e => handleHalfLifeChange(Number(e.target.value))}
            className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-center text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          />
          <span className="text-sm text-gray-500 dark:text-gray-400">
            {halfLife > 0
              ? `Score halved every ${halfLife} day${halfLife > 1 ? 's' : ''} without visit`
              : 'Decay disabled'}
          </span>
        </div>
      </div>
    </Card>
  );
}
