'use client';

import { useState, useEffect, useCallback } from 'react';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';

type Theme = 'light' | 'dark';

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>('light');

  useEffect(() => {
    (async () => {
      let saved: string | null = null;
      try {
        saved = await StorageManager.load(STORAGE_KEYS.THEME_PREFERENCE);
      } catch {
        // No saved preference
      }

      const resolved: Theme = saved
        ? (saved as Theme)
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';

      setThemeState(resolved);
      document.documentElement.classList.toggle('dark', resolved === 'dark');
    })();
  }, []);

  const toggleTheme = useCallback(async () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setThemeState(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    await StorageManager.save(STORAGE_KEYS.THEME_PREFERENCE, next);
  }, [theme]);

  return { theme, toggleTheme };
}
