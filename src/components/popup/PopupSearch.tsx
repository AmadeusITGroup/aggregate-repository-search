'use client';

import { forwardRef } from 'react';
import { Search, X } from 'lucide-react';

interface PopupSearchProps {
  query: string;
  onQueryChange: (value: string) => void;
  orgFilter: string;
  langFilter: string;
  orgs: string[];
  languages: string[];
  onOrgChange: (value: string) => void;
  onLangChange: (value: string) => void;
}

export const PopupSearch = forwardRef<HTMLInputElement, PopupSearchProps>(
  (
    { query, onQueryChange, orgFilter, langFilter, orgs, languages, onOrgChange, onLangChange },
    ref
  ) => {
    return (
      <div className="space-y-1.5 px-3 py-2">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            ref={ref}
            type="text"
            value={query}
            onChange={e => onQueryChange(e.target.value)}
            placeholder="Search... (e.g., repo-name, org:github lang:java)"
            className="w-full rounded-md border border-gray-300 bg-white py-1.5 pl-8 pr-7 text-xs
              placeholder:text-gray-400
              focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500
              dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
            autoComplete="off"
            autoFocus
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <div className="flex gap-1.5">
          <select
            value={orgFilter}
            onChange={e => onOrgChange(e.target.value)}
            className="flex-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[11px]
              dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          >
            <option value="">All orgs</option>
            {orgs.map(o => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <select
            value={langFilter}
            onChange={e => onLangChange(e.target.value)}
            className="flex-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[11px]
              dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          >
            <option value="">All languages</option>
            {languages.map(l => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  }
);

PopupSearch.displayName = 'PopupSearch';
