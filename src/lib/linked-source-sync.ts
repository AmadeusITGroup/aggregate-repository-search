import { isSafeRepoUrl } from './url-safety';
import type { RepositoryProp, LinkedSource } from '../types';

export interface ParsedTarball {
  repoProps: RepositoryProp[];
  updatedAt: string;
}

/**
 * Metadata parsed from a `latest.json`-style manifest: a small JSON document
 * (uncompressed) pointing at the actual compressed tarball, plus an opaque
 * `version` that can be compared across syncs to skip re-downloading the
 * tarball when nothing changed. Extra/unknown fields in the manifest are
 * ignored, so the format is forward-compatible.
 */
export interface SourceMetadata {
  tarballUrl: string;
  version?: string;
  updatedAt?: string;
}

/** Upper bound on a tarball's decompressed size, guarding against decompression bombs. */
export const MAX_INFLATED_BYTES = 50 * 1024 * 1024;

/** Inflates `buffer` to UTF-8 text, aborting as soon as the output exceeds `MAX_INFLATED_BYTES`. */
async function inflateToText(buffer: ArrayBuffer): Promise<string> {
  const { Inflate } = await import('pako');
  const inflator = new Inflate();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  inflator.onData = chunk => {
    size += chunk.byteLength;
    if (size > MAX_INFLATED_BYTES) {
      throw new Error(
        `Decompressed data exceeds the ${MAX_INFLATED_BYTES / 1024 / 1024} MB size limit.`
      );
    }
    text += decoder.decode(chunk, { stream: true });
  };
  inflator.push(buffer, true);
  if (inflator.err) throw new Error(inflator.msg);
  return text + decoder.decode();
}
export async function parseCompressedBuffer(buffer: ArrayBuffer): Promise<ParsedTarball> {
  const json = JSON.parse(await inflateToText(buffer));
  if (!Array.isArray(json.repositories)) {
    throw new Error('Expected a "repositories" array in the decompressed JSON.');
  }
  const repositories: Array<{
    org: string;
    name: string;
    html_url: string;
    language: string;
    fork?: boolean;
    archived?: boolean;
  }> = json.repositories;

  const seen = new Set<string>();
  const repoProps: RepositoryProp[] = [];
  let skippedUnsafeUrls = 0;

  for (const item of repositories) {
    const org = item.org;
    const key = `${org}\0${item.name}`;
    if (seen.has(key)) continue;
    if (!isSafeRepoUrl(item.html_url)) {
      skippedUnsafeUrls++;
      continue;
    }
    seen.add(key);
    const language = item.language != null ? item.language.toLowerCase() : '';
    repoProps.push({
      preference: 0,
      name: item.name,
      lowerCaseName: item.name.toLowerCase(),
      org,
      lowerCaseOrg: org.toLowerCase(),
      url: item.html_url,
      language,
      ...(item.fork !== undefined ? { fork: item.fork } : {}),
      ...(item.archived !== undefined ? { archived: item.archived } : {}),
    });
  }

  if (skippedUnsafeUrls > 0) {
    console.debug(`Skipped ${skippedUnsafeUrls} repositor(y/ies) with a non-http(s) URL`);
  }

  return { repoProps, updatedAt: json.updated_at ?? new Date().toISOString() };
}

/**
 * Attempts to interpret `buffer` as a `latest.json`-style manifest, i.e. a
 * plain (uncompressed) JSON object carrying a pointer to the tarball
 * (`tarball_url`, `tarball`, or `url`, checked in that order) and,
 * optionally, a `version` used to detect unchanged data (accepted as a
 * string or a number, e.g. an incrementing integer). A compressed tarball's
 * bytes are neither valid UTF-8 text nor JSON in general, so they naturally
 * fail to parse here and this returns `null`, letting the caller fall back
 * to treating `buffer` as the tarball itself.
 *
 * `baseUrl` is the manifest's own URL, used to resolve a relative tarball
 * pointer. The tarball must be served over http(s) from the manifest's own
 * origin, so a manifest can't redirect the extension's fetch to an origin the
 * user never agreed to; anything else throws.
 */
export function parseSourceMetadata(buffer: ArrayBuffer, baseUrl: string): SourceMetadata | null {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return null;
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }

  if (typeof json !== 'object' || json === null || Array.isArray(json)) return null;
  const obj = json as Record<string, unknown>;

  const rawTarballUrl = obj.tarball_url ?? obj.tarball ?? obj.url;
  if (typeof rawTarballUrl !== 'string' || !rawTarballUrl) return null;

  let tarballUrl: string;
  try {
    tarballUrl = new URL(rawTarballUrl, baseUrl).toString();
  } catch {
    return null;
  }
  if (!isSafeRepoUrl(tarballUrl) || new URL(tarballUrl).origin !== new URL(baseUrl).origin) {
    throw new Error(
      `The manifest's tarball URL (${tarballUrl}) must be an http(s) URL on the same origin as the manifest.`
    );
  }

  const rawVersion = obj.version;
  const version =
    typeof rawVersion === 'string' || typeof rawVersion === 'number'
      ? String(rawVersion)
      : undefined;

  const rawUpdatedAt = obj.updated_at ?? obj.updatedAt ?? obj.exportedAt;

  return {
    tarballUrl,
    version,
    updatedAt: typeof rawUpdatedAt === 'string' ? rawUpdatedAt : undefined,
  };
}

/**
 * Whether a linked source's tarball download can be skipped because the
 * manifest reports the same `version` already recorded from a previous
 * sync. Always returns false when either side has no version (e.g. the
 * manifest doesn't provide one, or this is the first sync of this link).
 */
export function shouldSkipTarballDownload(source: LinkedSource, metadata: SourceMetadata): boolean {
  return (
    metadata.version !== undefined &&
    source.lastVersion !== undefined &&
    source.lastVersion === metadata.version
  );
}

/**
 * Merges the freshly parsed repos of a linked tarball into the existing
 * cache. Manually-added repositories (`preference === 1`) are never tagged
 * or altered by link syncing. When `source.autoSync` is true, repos
 * previously tagged with this link but missing from the new tarball are
 * untagged (and dropped entirely if no other link/reason keeps them). When
 * `autoSync` is false, syncing is additive-only and never removes/untags
 * existing repos. A repository url shared by several linked tarballs is
 * kept as a single entry tagged by every link that references it.
 */
export function mergeLinkedRepos(
  existing: RepositoryProp[],
  source: LinkedSource,
  newItems: RepositoryProp[]
): RepositoryProp[] {
  const newByUrl = new Map(newItems.map(item => [item.url, item]));
  const consumedUrls = new Set<string>();
  const merged: RepositoryProp[] = [];

  for (const repo of existing) {
    if (repo.preference === 1) {
      if (newByUrl.has(repo.url)) consumedUrls.add(repo.url);
      merged.push(repo);
      continue;
    }

    const newVersion = newByUrl.get(repo.url);
    if (newVersion) {
      consumedUrls.add(repo.url);
      const sourceUrls = new Set(repo.sourceUrls ?? []);
      sourceUrls.add(source.url);
      merged.push({
        ...repo,
        name: newVersion.name,
        lowerCaseName: newVersion.lowerCaseName,
        language: newVersion.language,
        fork: newVersion.fork ?? repo.fork,
        archived: newVersion.archived ?? repo.archived,
        sourceUrls: [...sourceUrls],
      });
      continue;
    }

    const hasTag = repo.sourceUrls?.includes(source.url) ?? false;
    if (hasTag && source.autoSync) {
      const remaining = (repo.sourceUrls ?? []).filter(u => u !== source.url);
      if (remaining.length > 0) {
        merged.push({ ...repo, sourceUrls: remaining });
      }
      // else: no longer referenced by any link -> dropped
      continue;
    }

    merged.push(repo);
  }

  for (const item of newItems) {
    if (consumedUrls.has(item.url)) continue;
    merged.push({ ...item, sourceUrls: [source.url] });
  }

  return merged;
}

/** Removes a linked source's tag from repos, optionally deleting repos left untagged. */
export function untagLinkedRepos(
  existing: RepositoryProp[],
  sourceUrl: string,
  deleteUntaggedRepos: boolean
): RepositoryProp[] {
  const result: RepositoryProp[] = [];
  for (const repo of existing) {
    if (!repo.sourceUrls?.includes(sourceUrl)) {
      result.push(repo);
      continue;
    }
    const remaining = repo.sourceUrls.filter(u => u !== sourceUrl);
    if (remaining.length > 0) {
      result.push({ ...repo, sourceUrls: remaining });
      continue;
    }
    if (deleteUntaggedRepos) continue; // fully drop the repo
    const rest: RepositoryProp = { ...repo };
    delete rest.sourceUrls;
    result.push(rest);
  }
  return result;
}
