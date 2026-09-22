'use client';

import { Card } from '@/components/ui/Card';

export function UsagePanel() {
  return (
    <Card title="Usage">
      <div className="space-y-3">
        <div>
          <p className="mb-1 text-sm font-semibold">Syntax:</p>
          <code className="block rounded border border-blue-300 bg-blue-50 p-2 text-center text-sm dark:border-blue-700 dark:bg-blue-900/30">
            repo [<span className="text-blue-600 dark:text-blue-400">org:</span>organization] [
            <span className="text-blue-600 dark:text-blue-400">lang:</span>language] [
            <span className="text-blue-600 dark:text-blue-400">fork:</span>true|false] [
            <span className="text-blue-600 dark:text-blue-400">archived:</span>true|false]
            repository-name
          </code>
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold">Examples:</p>
          <ul className="space-y-1 text-sm">
            <li className="rounded border border-gray-200 px-3 py-1.5 dark:border-gray-700">
              <code>repo repository-name</code> — Search by repository name
            </li>
            <li className="rounded border border-gray-200 px-3 py-1.5 dark:border-gray-700">
              <code>repo org:github repository-name</code> — Search repositories in github
              organization
            </li>
            <li className="rounded border border-gray-200 px-3 py-1.5 dark:border-gray-700">
              <code>repo lang:typescript repository-name</code> — Search TypeScript repositories
            </li>
            <li className="rounded border border-gray-200 px-3 py-1.5 dark:border-gray-700">
              <code>repo org:github lang:typescript repository-name</code> — Combined search
            </li>
            <li className="rounded border border-gray-200 px-3 py-1.5 dark:border-gray-700">
              <code>repo fork:false repository-name</code> — Exclude forked repositories
            </li>
            <li className="rounded border border-gray-200 px-3 py-1.5 dark:border-gray-700">
              <code>repo archived:false repository-name</code> — Exclude archived repositories
            </li>
          </ul>
        </div>
      </div>
    </Card>
  );
}
