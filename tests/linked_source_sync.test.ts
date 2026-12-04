import { deflateSync } from 'zlib';
import {
  MAX_INFLATED_BYTES,
  parseCompressedBuffer,
  parseSourceMetadata,
  shouldSkipTarballDownload,
} from '../src/lib/linked-source-sync';
import type { LinkedSource } from '../src/types';

function jsonBuffer(value: unknown): ArrayBuffer {
  return new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
}

function compressedRepositoriesBuffer(payload: unknown): ArrayBuffer {
  const compressed = deflateSync(Buffer.from(JSON.stringify(payload)));
  return compressed.buffer.slice(
    compressed.byteOffset,
    compressed.byteOffset + compressed.byteLength
  );
}

function tarballBuffer(): ArrayBuffer {
  // A realistic tarball payload: deflate-compressed JSON. Its bytes are
  // neither valid UTF-8 text nor JSON, so parseSourceMetadata must reject it.
  const compressed = deflateSync(
    Buffer.from(JSON.stringify({ repositories: [], updated_at: '2024-01-01T00:00:00Z' }))
  );
  return compressed.buffer.slice(
    compressed.byteOffset,
    compressed.byteOffset + compressed.byteLength
  );
}

const BASE_URL = 'https://example.com/latest.json';

describe('parseSourceMetadata', () => {
  test('parses an absolute same-origin tarball_url', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({ tarball_url: 'https://example.com/repositories.json.gz', version: 'v1' }),
      BASE_URL
    );
    expect(metadata).toEqual({
      tarballUrl: 'https://example.com/repositories.json.gz',
      version: 'v1',
      updatedAt: undefined,
    });
  });

  test('resolves a relative tarball_url against the manifest URL', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({ tarball_url: 'repositories.json.gz', version: 'v2' }),
      BASE_URL
    );
    expect(metadata?.tarballUrl).toBe('https://example.com/repositories.json.gz');
  });

  test('accepts "url" as an alias for tarball_url', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({ url: 'https://example.com/repositories.json.gz' }),
      BASE_URL
    );
    expect(metadata?.tarballUrl).toBe('https://example.com/repositories.json.gz');
  });

  test('accepts "tarball" as an alias for tarball_url', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({ tarball: 'repositories.json.gz', version: 1 }),
      BASE_URL
    );
    expect(metadata?.tarballUrl).toBe('https://example.com/repositories.json.gz');
  });

  test('coerces a numeric version to a string', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({ tarball_url: 'https://example.com/repositories.json.gz', version: 1 }),
      BASE_URL
    );
    expect(metadata?.version).toBe('1');
  });

  test('accepts "exportedAt" as an alias for updated_at', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({
        tarball_url: 'https://example.com/repositories.json.gz',
        exportedAt: '2026-06-01T14:04:09.000Z',
      }),
      BASE_URL
    );
    expect(metadata?.updatedAt).toBe('2026-06-01T14:04:09.000Z');
  });

  test('parses the real-world SimpleHTTPServer latest.json shape', () => {
    // { "version": 1, "exportedAt": "...", "tarball": "1A-repos-search.json.gz" }
    const metadata = parseSourceMetadata(
      jsonBuffer({
        version: 1,
        exportedAt: '2026-06-01T14:04:09.000Z',
        tarball: '1A-repos-search.json.gz',
      }),
      'http://localhost:8000/latest.json'
    );
    expect(metadata).toEqual({
      tarballUrl: 'http://localhost:8000/1A-repos-search.json.gz',
      version: '1',
      updatedAt: '2026-06-01T14:04:09.000Z',
    });
  });

  test('prefers tarball_url over url when both are present', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({
        tarball_url: 'https://example.com/a.json.gz',
        url: 'https://example.com/b.json.gz',
      }),
      BASE_URL
    );
    expect(metadata?.tarballUrl).toBe('https://example.com/a.json.gz');
  });

  test('captures version and updated_at when present', () => {
    const metadata = parseSourceMetadata(
      jsonBuffer({
        tarball_url: 'https://example.com/repositories.json.gz',
        version: '2024-06-01T12:00:00Z',
        updated_at: '2024-06-01T12:00:00Z',
      }),
      BASE_URL
    );
    expect(metadata).toEqual({
      tarballUrl: 'https://example.com/repositories.json.gz',
      version: '2024-06-01T12:00:00Z',
      updatedAt: '2024-06-01T12:00:00Z',
    });
  });

  test('returns null when neither tarball_url nor url is present', () => {
    expect(parseSourceMetadata(jsonBuffer({ version: 'v1' }), BASE_URL)).toBeNull();
  });

  test('returns null for a JSON array', () => {
    expect(parseSourceMetadata(jsonBuffer([1, 2, 3]), BASE_URL)).toBeNull();
  });

  test('returns null for a JSON primitive', () => {
    expect(parseSourceMetadata(jsonBuffer('just a string'), BASE_URL)).toBeNull();
  });

  test('returns null for the compressed repositories tarball itself', () => {
    expect(parseSourceMetadata(tarballBuffer(), BASE_URL)).toBeNull();
  });

  test.each([
    ['another origin', 'https://intranet.example.org/repositories.json.gz'],
    ['an https -> http downgrade', 'http://example.com/repositories.json.gz'],
    ['a non-http(s) scheme', 'data:application/gzip;base64,AAAA'],
  ])('rejects a tarball_url pointing at %s', (_label, tarballUrl) => {
    expect(() => parseSourceMetadata(jsonBuffer({ tarball_url: tarballUrl }), BASE_URL)).toThrow(
      'same origin as the manifest'
    );
  });
});

describe('parseCompressedBuffer', () => {
  test('rejects a decompression bomb exceeding MAX_INFLATED_BYTES', async () => {
    const bomb = deflateSync(Buffer.alloc(MAX_INFLATED_BYTES + 1));
    const buffer = bomb.buffer.slice(bomb.byteOffset, bomb.byteOffset + bomb.byteLength);

    await expect(parseCompressedBuffer(buffer)).rejects.toThrow('size limit');
  });

  test('skips repositories with a non-http(s) html_url, keeps the rest', async () => {
    const buffer = compressedRepositoriesBuffer({
      repositories: [
        {
          org: 'safe-org',
          name: 'safe-repo',
          html_url: 'https://github.com/safe-org/safe-repo',
          language: 'go',
        },
        {
          org: 'evil-org',
          name: 'evil-repo',
          html_url: 'javascript:alert(1)',
          language: 'js',
        },
      ],
      updated_at: '2024-01-01T00:00:00Z',
    });

    const { repoProps } = await parseCompressedBuffer(buffer);
    expect(repoProps).toHaveLength(1);
    expect(repoProps[0].url).toBe('https://github.com/safe-org/safe-repo');
  });
});

describe('shouldSkipTarballDownload', () => {
  const baseSource: LinkedSource = { url: BASE_URL, autoSync: true };

  test('skips when the manifest version matches the last recorded version', () => {
    const source: LinkedSource = { ...baseSource, lastVersion: 'v1' };
    expect(shouldSkipTarballDownload(source, { tarballUrl: 'x', version: 'v1' })).toBe(true);
  });

  test('does not skip when versions differ', () => {
    const source: LinkedSource = { ...baseSource, lastVersion: 'v1' };
    expect(shouldSkipTarballDownload(source, { tarballUrl: 'x', version: 'v2' })).toBe(false);
  });

  test('does not skip on first sync (no lastVersion recorded yet)', () => {
    expect(shouldSkipTarballDownload(baseSource, { tarballUrl: 'x', version: 'v1' })).toBe(false);
  });

  test('does not skip when the manifest provides no version', () => {
    const source: LinkedSource = { ...baseSource, lastVersion: 'v1' };
    expect(shouldSkipTarballDownload(source, { tarballUrl: 'x' })).toBe(false);
  });
});
