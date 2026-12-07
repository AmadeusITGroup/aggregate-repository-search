import { RepositoriesCache } from '../src/lib/repositories-cache';
import { RankingStrategy } from '../src/lib/ranking-strategy';
import { escapeOmniboxXml, getSuggestions } from '../src/lib/search-engine';

describe('3-letter name + 3-letter query — exact match ranking', () => {
  let cache: RepositoriesCache;
  let rank: RankingStrategy;

  beforeEach(() => {
    cache = new RepositoriesCache();
    rank = new RankingStrategy();
    // Add the exact-match repo AFTER many substring-match repos to verify sort
    cache.add('myorg', 'api-gateway', 'https://github.com/myorg/api-gateway', 'go');
    cache.add('myorg', 'api-service', 'https://github.com/myorg/api-service', 'java');
    cache.add('myorg', 'rest-api', 'https://github.com/myorg/rest-api', 'python');
    cache.add('myorg', 'rapid-api', 'https://github.com/myorg/rapid-api', 'typescript');
    cache.add('myorg', 'api', 'https://github.com/myorg/api', 'go'); // exact match
  });

  test('exact 3-letter match appears first even without prior ranking', () => {
    const results = getSuggestions('api', rank, cache, []);
    // Exact match "api" must be first, ahead of "api-gateway", "rest-api", etc.
    expect(results[0].content).toBe('https://github.com/myorg/api');
  });

  test('prefix matches appear before substring matches', () => {
    const results = getSuggestions('api', rank, cache, []);
    const urls = results.map(r => r.content);
    const exactIdx = urls.indexOf('https://github.com/myorg/api');
    const prefixIdx = urls.indexOf('https://github.com/myorg/api-gateway');
    const substringIdx = urls.indexOf('https://github.com/myorg/rest-api');
    // exact < prefix < substring
    expect(exactIdx).toBeLessThan(prefixIdx);
    expect(prefixIdx).toBeLessThan(substringIdx);
  });

  test('visited repos still outrank unvisited exact matches', () => {
    // Simulate api-service being visited 10 times
    for (let i = 0; i < 10; i++) rank.update('https://github.com/myorg/api-service');
    const results = getSuggestions('api', rank, cache, []);
    // "api-service" has been visited and should outrank the unvisited exact match "api"
    expect(results[0].content).toBe('https://github.com/myorg/api-service');
    // But "api" (exact unvisited) still outranks other unvisited substring matches
    const urls = results.map(r => r.content);
    const exactIdx = urls.indexOf('https://github.com/myorg/api');
    const restApiIdx = urls.indexOf('https://github.com/myorg/rest-api');
    expect(exactIdx).toBeLessThan(restApiIdx);
  });

  test('3-letter query still finds all matching repos', () => {
    const results = getSuggestions('api', rank, cache, []);
    const urls = results.map(r => r.content);
    expect(urls).toContain('https://github.com/myorg/api');
    expect(urls).toContain('https://github.com/myorg/api-gateway');
    expect(urls).toContain('https://github.com/myorg/rest-api');
  });
});

describe('escapeOmniboxXml', () => {
  test('escapes XML markup injected through org/name', () => {
    expect(escapeOmniboxXml(`🟨 a&b \u25CF <url>"x'</url>`)).toBe(
      '🟨 a&amp;b \u25CF &lt;url&gt;&quot;x&apos;&lt;/url&gt;'
    );
  });
});
