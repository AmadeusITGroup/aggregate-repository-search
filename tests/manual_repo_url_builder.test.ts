describe('Manual Repository URL Builder', () => {
  type PlatformType = 'github' | 'gitlab' | 'bitbucket-server' | 'bitbucket-cloud' | 'other';

  function buildRepoUrl(
    platform: PlatformType,
    org: string,
    repo: string,
    host?: string,
    fullUrl?: string
  ): { url: string; org: string; name: string } | null {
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

  describe('GitHub', () => {
    test('builds valid GitHub URL', () => {
      const result = buildRepoUrl('github', 'facebook', 'react');
      expect(result).toEqual({
        url: 'https://github.com/facebook/react',
        org: 'facebook',
        name: 'react',
      });
    });

    test('returns null when missing org', () => {
      const result = buildRepoUrl('github', '', 'react');
      expect(result).toBeNull();
    });

    test('returns null when missing repo', () => {
      const result = buildRepoUrl('github', 'facebook', '');
      expect(result).toBeNull();
    });
  });

  describe('GitLab', () => {
    test('builds valid GitLab URL', () => {
      const result = buildRepoUrl('gitlab', 'gitlab-org', 'gitlab');
      expect(result).toEqual({
        url: 'https://gitlab.com/gitlab-org/gitlab',
        org: 'gitlab-org',
        name: 'gitlab',
      });
    });

    test('handles nested groups', () => {
      const result = buildRepoUrl('gitlab', 'group/subgroup', 'project');
      expect(result).toEqual({
        url: 'https://gitlab.com/group/subgroup/project',
        org: 'group/subgroup',
        name: 'project',
      });
    });
  });

  describe('Bitbucket Server', () => {
    test('builds valid Bitbucket Server URL', () => {
      const result = buildRepoUrl('bitbucket-server', 'GITHUB', 'codeql', 'bitbucket.company.com/git');
      expect(result).toEqual({
        url: 'https://bitbucket.company.com/git/projects/GITHUB/repos/codeql',
        org: 'GITHUB',
        name: 'codeql',
      });
    });

    test('strips protocol from host', () => {
      const result = buildRepoUrl(
        'bitbucket-server',
        'MYPROJ',
        'myrepo',
        'https://bitbucket.company.com'
      );
      expect(result).toEqual({
        url: 'https://bitbucket.company.com/projects/MYPROJ/repos/myrepo',
        org: 'MYPROJ',
        name: 'myrepo',
      });
    });

    test('returns null when missing host', () => {
      const result = buildRepoUrl('bitbucket-server', 'PROJ', 'repo');
      expect(result).toBeNull();
    });

    test('returns null when missing project', () => {
      const result = buildRepoUrl('bitbucket-server', '', 'repo', 'host.com');
      expect(result).toBeNull();
    });
  });

  describe('Bitbucket Cloud', () => {
    test('builds valid Bitbucket Cloud URL', () => {
      const result = buildRepoUrl('bitbucket-cloud', 'atlassian', 'python-bitbucket');
      expect(result).toEqual({
        url: 'https://bitbucket.org/atlassian/python-bitbucket',
        org: 'atlassian',
        name: 'python-bitbucket',
      });
    });
  });

  describe('Other/Custom', () => {
    test('parses custom git URL', () => {
      const result = buildRepoUrl(
        'other',
        '',
        '',
        undefined,
        'https://git.company.com/team/project'
      );
      expect(result).toEqual({
        url: 'https://git.company.com/team/project',
        org: 'team',
        name: 'project',
      });
    });

    test('strips .git extension', () => {
      const result = buildRepoUrl(
        'other',
        '',
        '',
        undefined,
        'https://git.example.com/myorg/myrepo.git'
      );
      expect(result).toEqual({
        url: 'https://git.example.com/myorg/myrepo.git',
        org: 'myorg',
        name: 'myrepo',
      });
    });

    test('handles deep paths', () => {
      const result = buildRepoUrl(
        'other',
        '',
        '',
        undefined,
        'https://git.example.com/group/subgroup/team/project'
      );
      expect(result).toEqual({
        url: 'https://git.example.com/group/subgroup/team/project',
        org: 'team',
        name: 'project',
      });
    });

    test('returns null for invalid URL', () => {
      const result = buildRepoUrl('other', '', '', undefined, 'not-a-url');
      expect(result).toBeNull();
    });

    test('returns null when path has less than 2 parts', () => {
      const result = buildRepoUrl(
        'other',
        '',
        '',
        undefined,
        'https://git.example.com/onlyonepart'
      );
      expect(result).toBeNull();
    });

    test('returns null when fullUrl is empty', () => {
      const result = buildRepoUrl('other', '', '', undefined, '');
      expect(result).toBeNull();
    });
  });
});
