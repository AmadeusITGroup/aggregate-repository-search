/**
 * Post-build script: extracts inline <script> tags from Next.js static export
 * HTML files and replaces them with external <script src="..."> references.
 * This is required for Chrome MV3 extensions which forbid inline scripts.
 *
 * Each HTML file gets its own prefixed script files to avoid collisions
 * (e.g., popup-inline-0.js, options-inline-0.js).
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'out');

function findHtmlFiles(dir) {
  const results = [];
  function walk(d) {
    for (const entry of readdirSync(d)) {
      const full = join(d, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith('.html')) results.push(full);
    }
  }
  walk(dir);
  return results;
}

const htmlFiles = findHtmlFiles(OUT_DIR);
console.log(`Found ${htmlFiles.length} HTML files to process`);

for (const htmlFile of htmlFiles) {
  let html = readFileSync(htmlFile, 'utf-8');
  const scriptDir = join(dirname(htmlFile), '_csp');
  mkdirSync(scriptDir, { recursive: true });

  // Use the page name as prefix to avoid collisions between pages
  const pagePrefix = basename(htmlFile, '.html'); // "popup", "options", "404"

  let scriptIndex = 0;
  const inlineScriptRegex = /<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g;

  html = html.replace(inlineScriptRegex, (match, content) => {
    if (!content.trim()) return match;

    const filename = `_csp/${pagePrefix}-${scriptIndex++}.js`;
    const scriptPath = join(dirname(htmlFile), filename);
    writeFileSync(scriptPath, content, 'utf-8');

    // Preserve original attributes (id, async, noModule, etc.)
    const tagOpen = match.match(/<script([^>]*)>/);
    const attrs = tagOpen ? tagOpen[1] : '';
    return `<script${attrs} src="./${filename}"></script>`;
  });

  // Inject extension-bridge.js only on options page (popup uses React hydration)
  if (pagePrefix === 'options') {
    html = html.replace('</body>', '<script src="./extension-bridge.js" defer></script></body>');
  }

  writeFileSync(htmlFile, html, 'utf-8');
  console.log(`  ${htmlFile}: extracted ${scriptIndex} inline scripts (prefix: ${pagePrefix})`);
}

console.log('CSP fix complete');
