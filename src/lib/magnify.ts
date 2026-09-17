const LANG_ICONS: Record<string, string> = {
  python: '\u{1F40D}',
  javascript: '\u{1F7E8}',
  typescript: '\u{1F537}',
  java: '\u2615',
  cpp: '\u26A1',
  'c++': '\u26A1',
  c: '\u26A1',
  go: '\u{1F535}',
  rust: '\u{1F980}',
  ruby: '\u{1F48E}',
  php: '\u{1F418}',
};

export function languageEmoji(lang: string | null | undefined): string {
  if (!lang) return '\u{1F4C4}';
  return LANG_ICONS[lang.toLowerCase()] ?? '\u{1F4C4}';
}
