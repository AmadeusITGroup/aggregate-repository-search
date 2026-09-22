'use client';

import { Settings, Sun, Moon } from 'lucide-react';

interface PopupHeaderProps {
  theme: string;
  onToggleTheme: () => void;
  onOpenOptions: () => void;
}

export function PopupHeader({ theme, onToggleTheme, onOpenOptions }: PopupHeaderProps) {
  return (
    <header className="flex items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-700">
      <img src="./icons/icon48.png" alt="ARS" className="h-6 w-6" />
      <h1 className="flex-1 text-sm font-semibold text-blue-600 dark:text-blue-400">
        Repository Search
      </h1>
      <button
        onClick={onToggleTheme}
        className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        title="Toggle theme"
        aria-label="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
      </button>
      <button
        onClick={onOpenOptions}
        className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        title="Open settings"
        aria-label="Open settings"
      >
        <Settings size={14} />
      </button>
    </header>
  );
}
