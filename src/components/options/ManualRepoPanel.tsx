'use client';

import { useState, useEffect } from 'react';
import { Plus, Trash2, ExternalLink, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { StorageManager } from '@/lib/storage-manager';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { RepositoriesCache } from '@/lib/repositories-cache';
import { browserAPI, isExtensionContext } from '@/lib/browser-api';
import type { RepositoryProp } from '@/types';

interface ManualRepoPanelProps {
  onUpdated: () => void;
}

type PlatformType = 'github' | 'gitlab' | 'bitbucket-server' | 'bitbucket-cloud' | 'other';

interface PlatformConfig {
  label: string;
  urlPattern: string;
  example: string;
}

const PLATFORMS: Record<PlatformType, PlatformConfig> = {
  github: {
    label: 'GitHub',
    urlPattern: 'https://github.com/{org}/{repo}',
    example: 'org: facebook, repo: react',
  },
  gitlab: {
    label: 'GitLab',
    urlPattern: 'https://gitlab.com/{org}/{repo}',
    example: 'org: gitlab-org, repo: gitlab',
  },
  'bitbucket-server': {
    label: 'Bitbucket Server',
    urlPattern: 'https://{host}/projects/{project}/repos/{repo}',
    example: 'host: bitbucket.company.com, project: MYPROJ, repo: myrepo',
  },
  'bitbucket-cloud': {
    label: 'Bitbucket Cloud',
    urlPattern: 'https://bitbucket.org/{workspace}/{repo}',
    example: 'workspace: atlassian, repo: python-bitbucket',
  },
  other: {
    label: 'Other / Custom',
    urlPattern: '{full_url}',
    example: 'Enter complete repository URL',
  },
};

export function ManualRepoPanel({ onUpdated }: ManualRepoPanelProps) {
  const [platform, setPlatform] = useState<PlatformType>('github');
  const [host, setHost] = useState('');
  const [org, setOrg] = useState('');
  const [repo, setRepo] = useState('');
  const [fullUrl, setFullUrl] = useState('');
  const [manualRepos, setManualRepos] = useState<RepositoryProp[]>([]);
  const [adding, setAdding] = useState(false);
  const [modal, setModal] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    loadManualRepos();
  }, []);

  async function loadManualRepos() {
    try {
      const cache = await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE);
      const manual = cache.filter((repo: RepositoryProp) => repo.preference === 1);
      setManualRepos(manual);
    } catch {
      setManualRepos([]);
    }
  }

  function buildRepoUrl(): { url: string; org: string; name: string } | null {
    try {
      let url: string;
      let orgName: string;
      let repoName: string;

      switch (platform) {
        case 'github':
          if (!org || !repo) return null;
          url = `https://github.com/${org}/${repo}`;
          orgName = org;
          repoName = repo;
          break;

        case 'gitlab':
          if (!org || !repo) return null;
          url = `https://gitlab.com/${org}/${repo}`;
          orgName = org;
          repoName = repo;
          break;

        case 'bitbucket-server':
          if (!host || !org || !repo) return null;
          const cleanHost = host.replace(/^https?:\/\//, '');
          url = `https://${cleanHost}/projects/${org}/repos/${repo}`;
          orgName = org;
          repoName = repo;
          break;

        case 'bitbucket-cloud':
          if (!org || !repo) return null;
          url = `https://bitbucket.org/${org}/${repo}`;
          orgName = org;
          repoName = repo;
          break;

        case 'other':
          if (!fullUrl) return null;
          const urlObj = new URL(fullUrl);
          const parts = urlObj.pathname.split('/').filter(Boolean);
          if (parts.length < 2) return null;
          url = fullUrl;
          orgName = parts[parts.length - 2];
          repoName = parts[parts.length - 1].replace(/\.git$/, '');
          break;

        default:
          return null;
      }

      return { url, org: orgName, name: repoName };
    } catch {
      return null;
    }
  }

  async function verifyGitHubRepository(
    org: string,
    name: string
  ): Promise<{ exists: boolean; language?: string; error?: string }> {
    try {
      const response = await fetch(`https://api.github.com/repos/${org}/${name}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });

      if (response.status === 404) {
        return { exists: false, error: 'Repository not found on GitHub' };
      }
      if (response.status === 403) {
        return { exists: true, language: '' };
      }
      if (!response.ok) {
        return { exists: true, language: '' };
      }

      const data = await response.json();
      return { exists: true, language: data.language || '' };
    } catch {
      return { exists: true, language: '' };
    }
  }

  async function addRepository() {
    setAdding(true);
    try {
      const parsed = buildRepoUrl();

      if (!parsed) {
        setModal({
          title: 'Invalid Input',
          message: 'Please fill in all required fields for the selected platform.',
        });
        setAdding(false);
        return;
      }

      const cache = new RepositoriesCache();
      try {
        cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE));
      } catch {
        // Empty cache
      }

      if (cache.has(parsed.url)) {
        setModal({
          title: 'Repository Already Exists',
          message: `The repository ${parsed.org}/${parsed.name} is already in the cache.`,
        });
        setAdding(false);
        return;
      }

      let language = '';

      if (platform === 'github') {
        const verification = await verifyGitHubRepository(parsed.org, parsed.name);

        if (!verification.exists) {
          setModal({
            title: 'Repository Not Found',
            message:
              verification.error ||
              `The repository ${parsed.org}/${parsed.name} does not exist on GitHub.`,
          });
          setAdding(false);
          return;
        }
        language = verification.language || '';
      }

      const newRepo: RepositoryProp = {
        preference: 1,
        name: parsed.name,
        lowerCaseName: parsed.name.toLowerCase(),
        org: parsed.org,
        lowerCaseOrg: parsed.org.toLowerCase(),
        url: parsed.url,
        language,
      };

      const allRepos = [...cache.get_repositories(), newRepo];
      cache.update(allRepos);

      const orgs = [...new Set(allRepos.map(r => r.org))].sort();

      await Promise.all([
        StorageManager.save(STORAGE_KEYS.REPOSITORIES_CACHE, cache.get_repositories()),
        StorageManager.save(STORAGE_KEYS.ORGS, orgs),
      ]);

      if (isExtensionContext()) {
        browserAPI.runtime
          .sendMessage({
            type: 'UPDATE_REPOSITORIES_CACHE',
            data: cache.get_repositories(),
          })
          .catch(() => {});
      }

      // Reset form
      setOrg('');
      setRepo('');
      setHost('');
      setFullUrl('');

      await loadManualRepos();
      onUpdated();

      setModal({
        title: 'Repository Added',
        message: `Successfully added ${parsed.org}/${parsed.name}${language ? ` (${language})` : ''}`,
      });
    } catch (error) {
      setModal({
        title: 'Error',
        message: error instanceof Error ? error.message : 'Failed to add repository',
      });
    }
    setAdding(false);
  }

  async function removeRepository(repo: RepositoryProp) {
    try {
      const cache = new RepositoriesCache();
      cache.update(await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE));

      const filtered = cache.get_repositories().filter(r => r.url !== repo.url);
      cache.update(filtered);

      const orgs = [...new Set(filtered.map(r => r.org))].sort();

      await Promise.all([
        StorageManager.save(STORAGE_KEYS.REPOSITORIES_CACHE, cache.get_repositories()),
        StorageManager.save(STORAGE_KEYS.ORGS, orgs),
      ]);

      if (isExtensionContext()) {
        browserAPI.runtime
          .sendMessage({
            type: 'UPDATE_REPOSITORIES_CACHE',
            data: cache.get_repositories(),
          })
          .catch(() => {});
      }

      await loadManualRepos();
      onUpdated();
    } catch (error) {
      setModal({
        title: 'Error',
        message: error instanceof Error ? error.message : 'Failed to remove repository',
      });
    }
  }

  return (
    <>
      <Card title="Add a repository">
        <div className="space-y-4">
          {/* Add Repository Form */}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/50">
            <h3 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
              Add Repository
            </h3>

            {/* Platform selector */}
            <div className="mb-3">
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                Platform
              </label>
              <Select
                value={platform}
                onChange={e => setPlatform(e.target.value as PlatformType)}
                options={Object.entries(PLATFORMS).map(([key, config]) => ({
                  value: key,
                  label: config.label,
                }))}
                disabled={adding}
              />
            </div>

            {/* Dynamic fields based on platform */}
            <div className="space-y-2">
              {platform === 'bitbucket-server' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                    Host (e.g., bitbucket.company.com)
                  </label>
                  <Input
                    type="text"
                    value={host}
                    onChange={e => setHost(e.target.value)}
                    placeholder="bitbucket.company.com"
                    disabled={adding}
                  />
                </div>
              )}

              {platform !== 'other' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                      {platform === 'bitbucket-server'
                        ? 'Project'
                        : platform === 'bitbucket-cloud'
                          ? 'Workspace'
                          : 'Organization'}
                    </label>
                    <Input
                      type="text"
                      value={org}
                      onChange={e => setOrg(e.target.value)}
                      placeholder={platform === 'bitbucket-server' ? 'MYPROJECT' : 'owner-name'}
                      disabled={adding}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                      Repository Name
                    </label>
                    <Input
                      type="text"
                      value={repo}
                      onChange={e => setRepo(e.target.value)}
                      placeholder="repository-name"
                      disabled={adding}
                      onKeyDown={e => e.key === 'Enter' && addRepository()}
                    />
                  </div>
                </>
              )}

              {platform === 'other' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                    Full Repository URL
                  </label>
                  <Input
                    type="text"
                    value={fullUrl}
                    onChange={e => setFullUrl(e.target.value)}
                    placeholder="https://git.company.com/org/repo"
                    disabled={adding}
                    onKeyDown={e => e.key === 'Enter' && addRepository()}
                  />
                </div>
              )}
            </div>

            {/* Preview */}
            {buildRepoUrl() && (
              <div className="mt-3 rounded bg-blue-50 p-2 dark:bg-blue-900/20">
                <p className="text-xs font-medium text-blue-800 dark:text-blue-300">Preview URL:</p>
                <p className="mt-1 font-mono text-xs text-blue-600 dark:text-blue-400">
                  {buildRepoUrl()?.url}
                </p>
              </div>
            )}

            {/* Action button */}
            <div className="mt-3">
              <Button
                onClick={addRepository}
                disabled={!buildRepoUrl() || adding}
                className="w-full"
              >
                {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                {adding ? 'Verifying...' : 'Add Repository'}
              </Button>
            </div>

            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              {PLATFORMS[platform].example}
            </p>
          </div>

          {/* Manual Repositories List */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                Manual Repositories ({manualRepos.length})
              </h3>
            </div>

            {manualRepos.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center dark:border-gray-600">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No manual repositories added yet.
                </p>
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                  Add your first repository using the form above.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {manualRepos.map(repo => (
                  <div
                    key={repo.url}
                    className="flex items-center justify-between rounded-lg border border-gray-200 bg-white p-3 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700/50"
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-medium text-gray-900 dark:text-gray-100">
                          {repo.org}/{repo.name}
                        </span>
                        {repo.language && (
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
                            {repo.language}
                          </span>
                        )}
                      </div>
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {repo.url}
                        <ExternalLink size={12} />
                      </a>
                    </div>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => removeRepository(repo)}
                      title="Remove repository"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.title ?? ''}>
        <div className="flex items-start gap-3">
          {modal?.title.includes('Error') ||
          modal?.title.includes('Invalid') ||
          modal?.title.includes('Already') ? (
            <AlertCircle className="mt-0.5 flex-shrink-0 text-red-500" size={20} />
          ) : (
            <CheckCircle className="mt-0.5 flex-shrink-0 text-green-500" size={20} />
          )}
          <p className="text-sm">{modal?.message}</p>
        </div>
      </Modal>
    </>
  );
}
