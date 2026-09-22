'use client';

import { Sun, Moon, Search, CloudDownload, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface OptionsHeaderProps {
  theme: string;
  onToggleTheme: () => void;
  mode: 'default' | 'search' | 'retrieve';
  onToggleSearch: () => void;
  onToggleRetrieve: () => void;
  hasCache: boolean;
}

export function OptionsHeader({
  theme,
  onToggleTheme,
  mode,
  onToggleSearch,
  onToggleRetrieve,
  hasCache,
}: OptionsHeaderProps) {
  return (
    <div className="flex items-center justify-between">
      <div className="w-28" />
      <div className="flex items-center gap-2">
        <img src="./icons/icon48.png" alt="ARS" className="h-10 w-10" />
        <h1 className="text-xl font-bold text-blue-600 dark:text-blue-400">
          Aggregate Repository Search
        </h1>
      </div>
      <div className="flex items-center gap-2">
        {hasCache && (
          <Button
            variant={mode === 'retrieve' ? 'primary' : 'ghost'}
            size="sm"
            onClick={onToggleRetrieve}
            title="Load & Update repositories"
          >
            {mode === 'retrieve' ? <ArrowLeft size={16} /> : <CloudDownload size={16} />}
          </Button>
        )}
        <Button
          variant={mode === 'search' ? 'primary' : 'ghost'}
          size="sm"
          onClick={onToggleSearch}
          title="Search repositories"
        >
          {mode === 'search' ? <ArrowLeft size={16} /> : <Search size={16} />}
        </Button>
        <Button variant="ghost" size="sm" onClick={onToggleTheme} title="Toggle theme">
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
      </div>
    </div>
  );
}
