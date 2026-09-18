/**
 * Generates a sample `repositories.gz` fixture matching the format expected
 * by the "Load repositories" file import (src/components/options/FileLoaderPanel.tsx):
 *
 *   { "repositories": [{ org, name, html_url, language, fork?, archived? }, ...], "updated_at": "<ISO date>" }
 *
 * `fork` and `archived` are optional and enable the `fork:`/`archived:` search
 * filters; any other field (e.g. `private`) is accepted but ignored.
 *
 * compressed with zlib deflate (or gzip — both are accepted by `pako.inflate`).
 *
 * Use this to seed local data for `pnpm dev` without needing a real export
 * from GitHub. Run with:
 *
 *   node scripts/generate-sample-data.mjs [outputPath]
 */

import { deflateSync } from 'zlib';
import { writeFileSync } from 'fs';

const outputPath = process.argv[2] ?? 'sample-repositories.gz';

const SAMPLE_REPOS = [
  { org: 'octocat', name: 'Hello-World', html_url: 'https://github.com/octocat/Hello-World', language: 'JavaScript' },
  { org: 'octocat', name: 'Spoon-Knife', html_url: 'https://github.com/octocat/Spoon-Knife', language: 'HTML' },
  { org: 'microsoft', name: 'TypeScript', html_url: 'https://github.com/microsoft/TypeScript', language: 'TypeScript' },
  { org: 'microsoft', name: 'vscode', html_url: 'https://github.com/microsoft/vscode', language: 'TypeScript' },
  { org: 'github', name: 'copilot-docs', html_url: 'https://github.com/github/copilot-docs', language: 'Markdown' },
  { org: 'facebook', name: 'react', html_url: 'https://github.com/facebook/react', language: 'JavaScript' },
  { org: 'golang', name: 'go', html_url: 'https://github.com/golang/go', language: 'Go' },
  { org: 'rust-lang', name: 'rust', html_url: 'https://github.com/rust-lang/rust', language: 'Rust' },
];

const payload = {
  repositories: SAMPLE_REPOS,
  updated_at: new Date().toISOString(),
};

const compressed = deflateSync(Buffer.from(JSON.stringify(payload)));
writeFileSync(outputPath, compressed);

console.log(`Wrote ${SAMPLE_REPOS.length} sample repositories to ${outputPath}`);
console.log('Load it via the options page "Load repositories" file input (pnpm dev -> /options).');
