'use client';

import { useState, useEffect, useCallback } from 'react';
import { StorageManager } from '@/lib/storage-manager';
import type { StorageSchema } from '@/types';

export function useStorage<K extends keyof StorageSchema>(key: K, defaultValue: StorageSchema[K]) {
  const [value, setValue] = useState<StorageSchema[K]>(defaultValue);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    StorageManager.load(key, defaultValue)
      .then(setValue)
      .catch(() => setValue(defaultValue))
      .finally(() => setLoading(false));
  }, [key, defaultValue]);

  const save = useCallback(
    async (newValue: StorageSchema[K]) => {
      setValue(newValue);
      await StorageManager.save(key, newValue);
    },
    [key]
  );

  return { value, save, loading };
}
