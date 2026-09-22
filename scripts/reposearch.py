#!/usr/bin/env python3
"""
CLI search tool for the aggregate-repos-search.json.gz file.

Usage:
    python scripts/search.py <query> [--limit N] [--file PATH]

Query syntax (same as the browser extension):
    <repoName>                   Search by repository name
    org:<org>                    Filter by organization
    lang:<language>              Filter by language
    org:<org> lang:<lang> <name> Combine filters

Examples:
    python scripts/search.py copilot
    python scripts/search.py "org:github copilot"
    python scripts/search.py "lang:typescript org:microsoft"
    python scripts/search.py copilot --limit 10
"""

import argparse
import gzip
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).parent
DEFAULT_FILE = SCRIPT_DIR / ".." / "retriever-metadata" / "aggregate-repos-search.json.gz"
DEFAULT_LIMIT = 30

LANG_ICONS = {
    "python": "🐍",
    "javascript": "🟨",
    "typescript": "🔷",
    "java": "☕",
    "cpp": "⚡",
    "c++": "⚡",
    "c": "⚡",
    "go": "🔵",
    "rust": "🦀",
    "ruby": "💎",
    "php": "🐘",
}


def language_emoji(lang: str | None) -> str:
    if not lang:
        return "📄"
    return LANG_ICONS.get(lang.lower(), "📄")


def load_repositories(file_path: Path) -> tuple[list[dict], str | None]:
    """Load and parse the .json.gz file (mirrors FileLoaderPanel.tsx logic)."""
    with gzip.open(file_path, "rt", encoding="utf-8") as f:
        data = json.load(f)

    seen = set()
    repos = []

    for item in data["repositories"]:
        org = item.get("org") or (item.get("owner") or {}).get("login", "")
        key = f"{org}\0{item['name']}"
        if key in seen:
            continue
        seen.add(key)
        language = (item.get("language") or "").lower()
        repos.append({
            "name": item["name"],
            "lower_name": item["name"].lower(),
            "org": org,
            "lower_org": org.lower(),
            "url": item["html_url"],
            "language": language,
        })

    return repos, data.get("updated_at")


def search(query: str, repos: list[dict], limit: int) -> list[dict]:
    """Search repos using the same logic as search-engine.ts + repositories-cache.ts."""
    parts = query.lower().split()
    org = ""
    language = ""
    repo_name = ""

    for part in parts:
        if part.startswith("org:"):
            org = part[4:]
        elif part.startswith("lang:"):
            language = part[5:]
        else:
            repo_name = part

    if org and language:
        results = [
            r for r in repos
            if org in r["lower_org"]
            and language in (r["language"] or "")
            and (not repo_name or repo_name in r["lower_name"])
        ]
    elif org:
        results = [
            r for r in repos
            if org in r["lower_org"]
            and (not repo_name or repo_name in r["lower_name"])
        ]
    elif language:
        results = [
            r for r in repos
            if language in (r["language"] or "")
            and (not repo_name or repo_name in r["lower_name"])
        ]
    elif repo_name:
        results = [r for r in repos if repo_name in r["lower_name"]]
    else:
        results = list(repos)

    def match_score(lower_name: str) -> int:
        if not repo_name:
            return 0
        if lower_name == repo_name:
            return 2
        if lower_name.startswith(repo_name):
            return 1
        return 0

    results.sort(key=lambda r: match_score(r["lower_name"]), reverse=True)
    return results[:limit]


def print_results(results: list[dict]) -> None:
    if not results:
        print("  (no results)")
        return
    for r in results:
        emoji = language_emoji(r["language"])
        lang = f"[{r['language']}]" if r["language"] else ""
        print(f"  {emoji}  {r['org']} / {r['name']}  {lang}")
        print(f"     {r['url']}")
        print()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Search repositories in the aggregate-repos-search.json.gz file.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("query", help='Search query, e.g. "copilot" or "org:github lang:typescript"')
    parser.add_argument("--limit", type=int, default=DEFAULT_LIMIT, metavar="N",
                        help=f"Max results to show (default: {DEFAULT_LIMIT})")
    parser.add_argument("--file", type=Path, default=DEFAULT_FILE,
                        help="Path to .json.gz file (default: retriever-metadata/aggregate-repos-search.json.gz)")
    args = parser.parse_args()

    try:
        repos, updated_at = load_repositories(args.file)
    except FileNotFoundError:
        print(f"Error: file not found: {args.file}", file=sys.stderr)
        sys.exit(1)
    except Exception as e:
        print(f"Error loading file: {e}", file=sys.stderr)
        sys.exit(1)

    results = search(args.query, repos, args.limit)

    print(f'\nSearching for: "{args.query}"  ({len(repos)} repos indexed, updated: {updated_at or "unknown"})')
    print(f"Found {len(results)} result(s):\n")
    print_results(results)


if __name__ == "__main__":
    main()
