'use client';

import React, { useState, useCallback } from 'react';

export function useKeyboardNav(itemCount: number) {
  const [activeIndex, setActiveIndex] = useState(-1);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (itemCount === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(prev => Math.min(prev + 1, itemCount - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(prev => Math.max(prev - 1, -1));
      }
    },
    [itemCount]
  );

  const reset = useCallback(() => setActiveIndex(-1), []);

  return { activeIndex, setActiveIndex, handleKeyDown, reset };
}
