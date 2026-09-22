import { gitlabProvider } from '../../src/lib/providers/gitlab';

function mockJsonResponse(body: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: (key: string) => headers[key.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

function mockErrorResponse(status: number, headers: Record<string, string> = {}): Response {
  return {
    ok: false,
    status,
    headers: { get: (key: string) => headers[key.toLowerCase()] ?? null },
    json: async () => ({ message: `${status} error` }),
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

describe('gitlabProvider', () => {
  test('exposes id/hostname/supportsLogin metadata', () => {
    expect(gitlabProvider.id).toBe('gitlab');
    expect(gitlabProvider.hostname).toBe('gitlab.com');
    expect(gitlabProvider.supportsLogin).toBe(false);
  });

  test('maps project fields and paginates via the X-Next-Page header', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockJsonResponse(
          [
            {
              path: 'gitlab',
              web_url: 'https://gitlab.com/gitlab-org/gitlab',
              namespace: { full_path: 'gitlab-org' },
              archived: false,
              forked_from_project: null,
            },
          ],
          { 'x-next-page': '2' }
        )
      )
      .mockResolvedValueOnce(
        mockJsonResponse(
          [
            {
              path: 'forked-project',
              web_url: 'https://gitlab.com/gitlab-org/forked-project',
              namespace: { full_path: 'gitlab-org' },
              archived: true,
              forked_from_project: { id: 1 },
            },
          ],
          { 'x-next-page': '' }
        )
      );

    const result = await gitlabProvider.fetchOrgRepos('gitlab-org', null);

    expect(result.error).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.repos).toEqual([
      {
        name: 'gitlab',
        org: 'gitlab-org',
        url: 'https://gitlab.com/gitlab-org/gitlab',
        language: '',
        fork: false,
        archived: false,
      },
      {
        name: 'forked-project',
        org: 'gitlab-org',
        url: 'https://gitlab.com/gitlab-org/forked-project',
        language: '',
        fork: true,
        archived: true,
      },
    ]);
  });

  test('returns "Organization not found" on 404', async () => {
    fetchMock.mockResolvedValueOnce(mockErrorResponse(404));
    const result = await gitlabProvider.fetchOrgRepos('missing-group', null);
    expect(result.error).toBe('Organization not found');
    expect(result.repos).toEqual([]);
  });

  test('reports rate limit info from ratelimit-* headers via onProgress', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse([], {
        'x-next-page': '',
        'ratelimit-remaining': '499',
        'ratelimit-limit': '500',
        'ratelimit-reset': String(Math.floor(Date.now() / 1000) + 60),
      })
    );

    const progressed: Array<{ remaining: number; limit: number } | null> = [];
    await gitlabProvider.fetchOrgRepos('gitlab-org', null, (_page, rateLimit) =>
      progressed.push(rateLimit ?? null)
    );

    expect(progressed).toEqual([{ remaining: 499, limit: 500, resetAt: expect.any(Date) }]);
  });

  test('sends a PRIVATE-TOKEN header when a token is given, and omits it for public (null) access', async () => {
    fetchMock.mockResolvedValueOnce(mockJsonResponse([], { 'x-next-page': '' }));
    await gitlabProvider.fetchOrgRepos('gitlab-org', 'my-token');
    const [, authedOptions] = fetchMock.mock.calls[0];
    expect('PRIVATE-TOKEN' in authedOptions.headers).toBe(true);

    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(mockJsonResponse([], { 'x-next-page': '' }));
    await gitlabProvider.fetchOrgRepos('gitlab-org', null);
    const [, publicOptions] = fetchMock.mock.calls[0];
    expect('PRIVATE-TOKEN' in publicOptions.headers).toBe(false);
  });
});
