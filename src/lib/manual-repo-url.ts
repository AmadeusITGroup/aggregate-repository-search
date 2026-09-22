import { isSafeRepoUrl } from './url-safety';

export type PlatformType = 'github' | 'gitlab' | 'bitbucket-server' | 'bitbucket-cloud' | 'other';

export interface PlatformConfig {
  label: string;
  urlPattern: string;
  example: string;
}

export const PLATFORMS: Record<PlatformType, PlatformConfig> = {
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

export interface BuiltRepoUrl {
  url: string;
  org: string;
  name: string;
}

export function buildRepoUrl(
  platform: PlatformType,
  org: string,
  repo: string,
  host?: string,
  fullUrl?: string
): BuiltRepoUrl | null {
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

      case 'bitbucket-server': {
        if (!host || !org || !repo) return null;
        const cleanHost = host.replace(/^https?:\/\//, '');
        url = `https://${cleanHost}/projects/${org}/repos/${repo}`;
        orgName = org;
        repoName = repo;
        break;
      }

      case 'bitbucket-cloud':
        if (!org || !repo) return null;
        url = `https://bitbucket.org/${org}/${repo}`;
        orgName = org;
        repoName = repo;
        break;

      case 'other': {
        if (!fullUrl) return null;
        const urlObj = new URL(fullUrl);
        const parts = urlObj.pathname.split('/').filter(Boolean);
        if (parts.length < 2) return null;
        url = fullUrl;
        orgName = parts[parts.length - 2];
        repoName = parts[parts.length - 1].replace(/\.git$/, '');
        break;
      }

      default:
        return null;
    }

    if (!isSafeRepoUrl(url)) return null;
    return { url, org: orgName, name: repoName };
  } catch {
    return null;
  }
}
