import { codebergProvider } from '../../src/lib/providers/codeberg';

function mockJsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => body,
  } as unknown as Response;
}

function mockErrorResponse(status: number): Response {
  return {
    ok: false,
    status,
    headers: { get: () => null },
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

describe('codebergProvider', () => {
  test('exposes id/hostname/supportsLogin metadata', () => {
    expect(codebergProvider.id).toBe('codeberg');
    expect(codebergProvider.hostname).toBe('codeberg.org');
    expect(codebergProvider.supportsLogin).toBe(false);
  });

  test('maps repo fields and paginates until an empty page is returned', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockJsonResponse([
          {
            name: 'forgejo',
            html_url: 'https://codeberg.org/forgejo/forgejo',
            language: 'Go',
            fork: false,
            archived: false,
            owner: { login: 'forgejo' },
          },
        ])
      )
      .mockResolvedValueOnce(mockJsonResponse([]));

    const result = await codebergProvider.fetchOrgRepos('forgejo', null);

    expect(result.error).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.repos).toEqual([
      {
        name: 'forgejo',
        org: 'forgejo',
        url: 'https://codeberg.org/forgejo/forgejo',
        language: 'go',
        fork: false,
        archived: false,
      },
    ]);
  });

  test('defaults language to an empty string when missing', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockJsonResponse([
          {
            name: 'no-lang',
            html_url: 'https://codeberg.org/acme/no-lang',
            language: '',
            fork: false,
            archived: false,
            owner: { login: 'acme' },
          },
        ])
      )
      .mockResolvedValueOnce(mockJsonResponse([]));

    const result = await codebergProvider.fetchOrgRepos('acme', null);
    expect(result.repos[0].language).toBe('');
  });

  test('returns "Organization not found" on 404', async () => {
    fetchMock.mockResolvedValueOnce(mockErrorResponse(404));
    const result = await codebergProvider.fetchOrgRepos('missing-org', null);
    expect(result.error).toBe('Organization not found');
    expect(result.repos).toEqual([]);
  });

  test('never reports a rate limit (Codeberg headers are not parsed)', async () => {
    fetchMock.mockResolvedValueOnce(mockJsonResponse([]));
    const progressed: unknown[] = [];
    await codebergProvider.fetchOrgRepos('forgejo', null, (_page, rateLimit) =>
      progressed.push(rateLimit)
    );
    expect(progressed).toEqual([null]);
  });

  test('sends an Authorization header when a token is given, and omits it for public (null) access', async () => {
    fetchMock.mockResolvedValueOnce(mockJsonResponse([]));
    await codebergProvider.fetchOrgRepos('forgejo', 'my-token');
    const [, authedOptions] = fetchMock.mock.calls[0];
    expect('Authorization' in authedOptions.headers).toBe(true);

    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(mockJsonResponse([]));
    await codebergProvider.fetchOrgRepos('forgejo', null);
    const [, publicOptions] = fetchMock.mock.calls[0];
    expect('Authorization' in publicOptions.headers).toBe(false);
  });
});
