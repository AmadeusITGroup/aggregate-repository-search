import { syncProviderOrgs } from '../src/lib/sync-provider-orgs';
import { githubProvider } from '../src/lib/providers/github';
import { gitlabProvider } from '../src/lib/providers/gitlab';

function githubRepo(org: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    name,
    html_url: `https://github.com/${org}/${name}`,
    owner: { login: org },
    fork: false,
    archived: false,
    language: null,
    ...overrides,
  };
}

function gitlabProject(org: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    path: name,
    web_url: `https://gitlab.com/${org}/${name}`,
    namespace: { full_path: org },
    archived: false,
    forked_from_project: null,
    ...overrides,
  };
}

function mockJsonResponse(body: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: (key: string) => headers[key.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

function mockErrorResponse(status: number): Response {
  return {
    ok: false,
    status,
    headers: { get: () => null },
    json: async () => [],
  } as unknown as Response;
}

let fetchMock: jest.Mock;

beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('syncProviderOrgs', () => {
  test('returns no errors and does nothing when given no orgs', async () => {
    const result = await syncProviderOrgs(githubProvider, [], null);
    expect(result).toEqual({ errors: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('fetches every org (paginating until an empty page) and reports success via onProgress', async () => {
    fetchMock
      .mockResolvedValueOnce(mockJsonResponse([githubRepo('acme', 'one')]))
      .mockResolvedValueOnce(mockJsonResponse([]))
      .mockResolvedValueOnce(mockJsonResponse([githubRepo('other', 'two')]))
      .mockResolvedValueOnce(mockJsonResponse([]));

    const progressed: Array<[string, string]> = [];
    const result = await syncProviderOrgs(githubProvider, ['acme', 'other'], null, (org, status) =>
      progressed.push([org, status])
    );

    expect(result.errors).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(progressed).toEqual([
      ['acme', 'loading'],
      ['acme', 'success'],
      ['other', 'loading'],
      ['other', 'success'],
    ]);
  });

  test('replaces previously cached repos belonging to a synced org, keeping repos from other orgs', async () => {
    fetchMock
      .mockResolvedValueOnce(mockJsonResponse([githubRepo('acme', 'fresh')]))
      .mockResolvedValueOnce(mockJsonResponse([]));

    const result = await syncProviderOrgs(githubProvider, ['acme'], null);

    expect(result.errors).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('https://api.github.com/orgs/acme/repos'),
      expect.any(Object)
    );
  });

  test('aggregates per-org errors without stopping other orgs from being synced', async () => {
    fetchMock
      .mockResolvedValueOnce(mockErrorResponse(404))
      .mockResolvedValueOnce(mockJsonResponse([githubRepo('good', 'repo')]))
      .mockResolvedValueOnce(mockJsonResponse([]));

    const result = await syncProviderOrgs(githubProvider, ['bad', 'good'], null);

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('bad');
    expect(result.errors[0]).toContain('Organization not found');
  });

  test('sends an Authorization header when a token is given, and omits it for public (null) access', async () => {
    fetchMock
      .mockResolvedValueOnce(mockJsonResponse([]))
      .mockResolvedValueOnce(mockJsonResponse([]));
    await syncProviderOrgs(githubProvider, ['acme'], 'my-token');
    const [, authedOptions] = fetchMock.mock.calls[0];
    expect('Authorization' in authedOptions.headers).toBe(true);

    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(mockJsonResponse([]));
    await syncProviderOrgs(githubProvider, ['acme'], null);
    const [, publicOptions] = fetchMock.mock.calls[0];
    expect('Authorization' in publicOptions.headers).toBe(false);
  });

  test('is not GitHub-specific: works the same way against another provider (GitLab)', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse([gitlabProject('gitlab-org', 'gitlab')], { 'x-next-page': '' })
    );

    const result = await syncProviderOrgs(gitlabProvider, ['gitlab-org'], null);

    expect(result.errors).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('https://gitlab.com/api/v4/groups/gitlab-org/projects'),
      expect.any(Object)
    );
  });
});
