# Contributing to Aggregate Repository Search

Thanks for your interest in contributing! This document covers how to set up
your environment, the expected code standards, and how to submit changes.

## Getting started

```bash
corepack enable
pnpm install
```

Run the popup/options pages locally without loading the browser extension:

```bash
pnpm dev
```

Then open http://localhost:3000/popup or http://localhost:3000/options.
See the [README](../README.md) for details on this dev-only fallback mode.

Outside an extension context, `chrome`/`browser` APIs aren't available, so the
app falls back to `localStorage` for persistence and to an in-page search
(`src/lib/local-search.ts`) instead of messaging the background script. Use
the options page's "Load repositories" panels (file import, GitHub org fetch,
or manual add) to seed some data, then search it from `/popup`. This dev-only
fallback path has no effect on the packaged extension.

To seed the "Load repositories" file import with some fixture data instead of
a real export, generate a sample `.gz` file:

```bash
pnpm run dev:sample-data
```

This writes `sample-repositories.gz` to the repo root — upload it from the
options page's "Repository file (.gz)" input.

Features that require real browser APIs (keyboard shortcuts, omnibox) aren't
available in this mode — fetching public GitHub, GitLab, and Codeberg repos
still works, since it's a plain `fetch` call.

## Building the extension

```bash
pnpm run prebuild:firefox   # or prebuild:chrome
pnpm run build
```

## Code standards

- **Lint:** `pnpm run lint` (ESLint, see [eslint.config.mjs](../eslint.config.mjs))
- **Format:** `pnpm run format:check` / `pnpm run format` (Prettier)
- **Tests:** `pnpm test` (Jest). Add or update tests under [tests/](../tests) for
  any behavior change.

All of the above run in CI on every pull request
(see [.github/workflows/checks.yml](workflows/checks.yml)) and must pass before
a PR can be merged.

### Pre-commit hooks (optional but recommended)

This repo ships a [pre-commit](https://pre-commit.com/)-compatible config
([.pre-commit-config.yaml](../.pre-commit-config.yaml)) that runs basic
hygiene checks plus `pnpm run lint` and `pnpm run format`. Use
[prek](https://prek.j178.dev/) (a fast, drop-in Rust replacement for
`pre-commit`) to run it:

```bash
pipx install prek   # or: brew install prek
prek install
```

## Commit messages

Please use [Conventional Commits](https://www.conventionalcommits.org/)
(`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, ...) as seen in the existing
git history.

## Submitting a pull request

1. Fork the repository and create a branch from `main`.
2. Make your change, keeping it focused and small where possible.
3. Ensure `pnpm run format:check`, `pnpm run lint`, `pnpm run build`, and
   `pnpm test` all pass locally.
4. Open a pull request against `main` describing the change and its motivation.

## Reporting bugs / requesting features

Please use the issue templates provided when opening a new issue.

## Security issues

See [SECURITY.md](SECURITY.md) for how to report a vulnerability.
