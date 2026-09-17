'use client';

import { useRef, useEffect, useState } from 'react';
import { Pin, GripVertical } from 'lucide-react';
import { clsx } from 'clsx';
import type { SearchSuggestion } from '@/types';
import { Spinner } from '@/components/ui/Spinner';

interface PopupResultsProps {
  results: SearchSuggestion[];
  query: string;
  activeIndex: number;
  loading: boolean;
  onSelect: (url: string) => void;
  onMiddleClick: (url: string) => void;
  onTogglePin: (url: string) => void;
  reorderable?: boolean;
  onReorder?: (orderedUrls: string[]) => void;
}

function parseSuggestion(desc: string) {
  const parts = desc.split(' \u25CF ');
  if (parts.length === 2) {
    const prefix = parts[0];
    const spaceIdx = prefix.indexOf(' ');
    return {
      emoji: spaceIdx !== -1 ? prefix.substring(0, spaceIdx) : '',
      org: spaceIdx !== -1 ? prefix.substring(spaceIdx + 1) : prefix,
      name: parts[1],
    };
  }
  return { emoji: '', org: '', name: desc };
}

function extractPrefixValue(query: string, prefix: string): string {
  const part = query
    .toLowerCase()
    .split(' ')
    .find(p => p.startsWith(prefix));
  return part ? part.slice(prefix.length) : '';
}

function highlightTerms(text: string, terms: string[], colorClass: string) {
  const cleanTerms = terms.filter(t => t !== '');
  if (cleanTerms.length === 0) return text;

  const pattern = cleanTerms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const regex = new RegExp(`(${pattern})`, 'gi');
  const splitParts = text.split(regex);

  return splitParts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className={clsx('rounded px-0.5', colorClass)}>
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function highlightName(text: string, query: string) {
  const terms = query
    .toLowerCase()
    .split(' ')
    .filter(p => !p.startsWith('org:') && !p.startsWith('lang:') && p !== '');
  return highlightTerms(text, terms, 'bg-amber-200/80 dark:bg-amber-400/30');
}

function highlightOrg(text: string, query: string) {
  const orgTerm = extractPrefixValue(query, 'org:');
  return highlightTerms(text, orgTerm ? [orgTerm] : [], 'bg-sky-400/90 dark:bg-sky-400/50');
}

export function PopupResults({
  results,
  query,
  activeIndex,
  loading,
  onSelect,
  onMiddleClick,
  onTogglePin,
  reorderable = false,
  onReorder,
}: PopupResultsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  useEffect(() => {
    if (activeIndex >= 0 && listRef.current) {
      const el = listRef.current.children[activeIndex] as HTMLElement | undefined;
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  if (loading) {
    return (
      <div className="flex justify-center py-6">
        <Spinner size="sm" />
      </div>
    );
  }

  if (query && results.length === 0) {
    return (
      <div className="py-4 text-center text-xs text-gray-500 dark:text-gray-400">
        No repositories found.
      </div>
    );
  }

  if (results.length === 0) return null;

  function handleDragStart(e: React.DragEvent, index: number) {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleDragOver(e: React.DragEvent, index: number) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOverIndex(index);
  }

  function handleDrop(e: React.DragEvent, index: number) {
    e.preventDefault();
    if (dragIndex === null || dragIndex === index) {
      setDragIndex(null);
      setOverIndex(null);
      return;
    }
    const reordered = [...results];
    const [moved] = reordered.splice(dragIndex, 1);
    reordered.splice(index, 0, moved);
    setDragIndex(null);
    setOverIndex(null);
    onReorder?.(reordered.map(s => s.content));
  }

  function handleDragEnd() {
    setDragIndex(null);
    setOverIndex(null);
  }

  return (
    <div ref={listRef}>
      {results.map((r, i) => {
        const { emoji, org, name } = parseSuggestion(r.description);
        return (
          <div
            key={r.content}
            draggable={reorderable}
            onDragStart={reorderable ? e => handleDragStart(e, i) : undefined}
            onDragOver={reorderable ? e => handleDragOver(e, i) : undefined}
            onDrop={reorderable ? e => handleDrop(e, i) : undefined}
            onDragEnd={reorderable ? handleDragEnd : undefined}
            className={clsx(
              'group flex items-center gap-2 rounded px-2.5 py-1.5 text-xs transition-colors',
              'cursor-pointer',
              reorderable && overIndex === i && dragIndex !== i && 'ring-1 ring-blue-400',
              reorderable && dragIndex === i && 'opacity-50',
              i === activeIndex
                ? 'bg-blue-600 text-white [&_mark]:bg-white/30 [&_mark]:text-white'
                : 'text-gray-900 hover:bg-blue-600 hover:text-white dark:text-gray-100 [&:hover_mark]:bg-white/30 [&:hover_mark]:text-white'
            )}
            onClick={() => onSelect(r.content)}
            onAuxClick={e => {
              if (e.button === 1) {
                e.preventDefault();
                onMiddleClick(r.content);
              }
            }}
            title={r.content}
          >
            {reorderable && (
              <GripVertical
                size={11}
                className="shrink-0 cursor-grab opacity-0 transition-opacity group-hover:opacity-60 active:cursor-grabbing"
              />
            )}
            {r.pinned && <Pin size={10} className="shrink-0 fill-current opacity-60" />}
            <span className="shrink-0 text-sm">{emoji}</span>
            <span className="min-w-0 truncate font-medium">{highlightName(name, query)}</span>
            <span
              className={clsx(
                'ml-auto shrink-0 text-[11px]',
                i === activeIndex ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'
              )}
            >
              {highlightOrg(org, query)}
            </span>
            <button
              onClick={e => {
                e.stopPropagation();
                onTogglePin(r.content);
              }}
              className={clsx(
                'shrink-0 rounded p-0.5 opacity-0 transition-opacity group-hover:opacity-100',
                r.pinned ? 'opacity-60' : ''
              )}
              title={r.pinned ? 'Unpin' : 'Pin'}
            >
              <Pin size={11} className={r.pinned ? 'fill-current' : ''} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
