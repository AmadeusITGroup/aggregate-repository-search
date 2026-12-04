import { deflateSync } from 'zlib';
import {
  DEFAULT_SYNC_INTERVAL_HOURS,
  MAX_DOWNLOAD_BYTES,
  applySyncResult,
  fetchAndSyncSource,
  syncAllLinkedSources,
} from '../src/lib/sync-linked-sources';
import type { LinkedSource } from '../src/types';

function jsonBuffer(value: unknown): ArrayBuffer {
  return new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
}

function tarballBuffer(
  repositories: Array<{ org: string; name: string; html_url: string; language?: string }>
): ArrayBuffer {
  const compressed = deflateSync(
    Buffer.from(JSON.stringify({ repositories, updated_at: '2024-01-01T00:00:00Z' }))
  );
  return compressed.buffer.slice(
    compressed.byteOffset,
    compressed.byteOffset + compressed.byteLength
  );
}

function mockResponse(buffer: ArrayBuffer, status = 200): Response {
  return new Response(buffer, { status });
}

let fetchMock: jest.Mock;

beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('fetchAndSyncSource', () => {
  test('syncs a direct tarball link without a manifest', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse(
        tarballBuffer([{ org: 'acme', name: 'repo', html_url: 'https://github.com/acme/repo' }])
      )
    );
    const source: LinkedSource = {
      url: 'https://example.com/repositories.json.gz',
      autoSync: true,
    };

    const result = await fetchAndSyncSource(source);

    expect(result).toEqual({ version: undefined, skipped: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('fetches the tarball referenced by a manifest and reports its version', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockResponse(jsonBuffer({ version: 3, tarball: 'repositories.json.gz' }))
      )
      .mockResolvedValueOnce(
        mockResponse(
          tarballBuffer([{ org: 'acme', name: 'repo', html_url: 'https://github.com/acme/repo' }])
        )
      );
    const source: LinkedSource = { url: 'https://example.com/latest.json', autoSync: true };

    const result = await fetchAndSyncSource(source);

    expect(result).toEqual({ version: '3', skipped: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://example.com/repositories.json.gz', {
      redirect: 'error',
    });
  });

  test('skips the tarball download when the manifest version is unchanged', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse(jsonBuffer({ version: 3, tarball: 'repositories.json.gz' }))
    );
    const source: LinkedSource = {
      url: 'https://example.com/latest.json',
      autoSync: true,
      lastVersion: '3',
    };

    const result = await fetchAndSyncSource(source);

    expect(result).toEqual({ version: '3', skipped: true });
    expect(fetchMock).toHaveBeenCalledTimes(1); // tarball never fetched
  });

  test('re-downloads the tarball when the manifest version changed', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockResponse(jsonBuffer({ version: 4, tarball: 'repositories.json.gz' }))
      )
      .mockResolvedValueOnce(mockResponse(tarballBuffer([])));
    const source: LinkedSource = {
      url: 'https://example.com/latest.json',
      autoSync: true,
      lastVersion: '3',
    };

    const result = await fetchAndSyncSource(source);

    expect(result).toEqual({ version: '4', skipped: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('surfaces an HTTP error from the source URL', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(new ArrayBuffer(0), 404));
    const source: LinkedSource = { url: 'https://example.com/missing.gz', autoSync: true };

    await expect(fetchAndSyncSource(source)).rejects.toThrow('404');
  });

  test('aborts a download exceeding MAX_DOWNLOAD_BYTES', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(new ArrayBuffer(MAX_DOWNLOAD_BYTES + 1)));
    const source: LinkedSource = { url: 'https://example.com/huge.gz', autoSync: true };

    await expect(fetchAndSyncSource(source)).rejects.toThrow('size limit');
  });

  test('refuses a manifest pointing the tarball at another origin without fetching it', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse(jsonBuffer({ tarball_url: 'http://192.168.0.1/reboot' }))
    );
    const source: LinkedSource = { url: 'https://example.com/latest.json', autoSync: true };

    await expect(fetchAndSyncSource(source)).rejects.toThrow('same origin as the manifest');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('applySyncResult', () => {
  test('sets lastVersion and lastSyncedAt when a version is reported', () => {
    const source: LinkedSource = { url: 'https://example.com/latest.json', autoSync: true };
    const updated = applySyncResult(source, { version: '5', skipped: true });

    expect(updated.lastVersion).toBe('5');
    expect(updated.lastSyncedAt).toEqual(expect.any(String));
  });

  test('clears lastVersion when no version is reported (direct tarball link)', () => {
    const source: LinkedSource = {
      url: 'https://example.com/repos.gz',
      autoSync: true,
      lastVersion: 'stale',
    };
    const updated = applySyncResult(source, { version: undefined, skipped: false });

    expect(updated.lastVersion).toBeUndefined();
  });
});

describe('syncAllLinkedSources', () => {
  test('syncs every source and reports errors for failing ones without stopping others', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockResponse(tarballBuffer([{ org: 'a', name: 'r1', html_url: 'https://github.com/a/r1' }]))
      )
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(
        mockResponse(tarballBuffer([{ org: 'b', name: 'r2', html_url: 'https://github.com/b/r2' }]))
      );

    const sources: LinkedSource[] = [
      { url: 'https://example.com/one.gz', autoSync: true },
      { url: 'https://example.com/two.gz', autoSync: true },
      { url: 'https://example.com/three.gz', autoSync: true },
    ];
    const progressed: (string | null)[] = [];

    const { updatedSources, errors } = await syncAllLinkedSources(sources, url =>
      progressed.push(url)
    );

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('two.gz');
    expect(updatedSources[0].lastSyncedAt).toEqual(expect.any(String));
    expect(updatedSources[1]).toBe(sources[1]); // unchanged when the sync failed
    expect(updatedSources[2].lastSyncedAt).toEqual(expect.any(String));
    expect(progressed).toEqual([
      'https://example.com/one.gz',
      'https://example.com/two.gz',
      'https://example.com/three.gz',
      null,
    ]);
  });
});

describe('DEFAULT_SYNC_INTERVAL_HOURS', () => {
  test('defaults to one week', () => {
    expect(DEFAULT_SYNC_INTERVAL_HOURS).toBe(168);
  });
});
