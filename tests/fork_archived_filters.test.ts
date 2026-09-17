import { RepositoriesCache } from '../src/lib/repositories-cache';
import { RankingStrategy } from '../src/lib/ranking-strategy';
import { getSuggestions } from '../src/lib/search-engine';

describe('fork: and archived: filters', () => {
  let cache: RepositoriesCache;
  let rank: RankingStrategy;

  beforeEach(() => {
    cache = new RepositoriesCache();
    rank = new RankingStrategy();
    cache.add('myorg', 'normal-repo', 'https://github.com/myorg/normal-repo', 'go', false, false);
    cache.add('myorg', 'forked-repo', 'https://github.com/myorg/forked-repo', 'go', true, false);
    cache.add(
      'myorg',
      'archived-repo',
      'https://github.com/myorg/archived-repo',
      'go',
      false,
      true
    );
    cache.add('myorg', 'legacy-repo', 'https://github.com/myorg/legacy-repo', 'go');
  });

  test('fork:false excludes forks and includes repos without fork info', () => {
    const results = getSuggestions('fork:false', rank, cache, []);
    const urls = results.map(r => r.content);
    expect(urls).toContain('https://github.com/myorg/normal-repo');
    expect(urls).toContain('https://github.com/myorg/archived-repo');
    expect(urls).toContain('https://github.com/myorg/legacy-repo');
    expect(urls).not.toContain('https://github.com/myorg/forked-repo');
  });

  test('fork:true only returns forks', () => {
    const results = getSuggestions('fork:true', rank, cache, []);
    const urls = results.map(r => r.content);
    expect(urls).toEqual(['https://github.com/myorg/forked-repo']);
  });

  test('archived:false excludes archived and includes repos without archived info', () => {
    const results = getSuggestions('archived:false', rank, cache, []);
    const urls = results.map(r => r.content);
    expect(urls).toContain('https://github.com/myorg/normal-repo');
    expect(urls).toContain('https://github.com/myorg/forked-repo');
    expect(urls).toContain('https://github.com/myorg/legacy-repo');
    expect(urls).not.toContain('https://github.com/myorg/archived-repo');
  });

  test('archived:true only returns archived repos', () => {
    const results = getSuggestions('archived:true', rank, cache, []);
    const urls = results.map(r => r.content);
    expect(urls).toEqual(['https://github.com/myorg/archived-repo']);
  });

  test('fork:false and archived:false can be combined with org and name filters', () => {
    const results = getSuggestions('org:myorg fork:false archived:false repo', rank, cache, []);
    const urls = results.map(r => r.content);
    expect(urls).toContain('https://github.com/myorg/normal-repo');
    expect(urls).toContain('https://github.com/myorg/legacy-repo');
    expect(urls).not.toContain('https://github.com/myorg/forked-repo');
    expect(urls).not.toContain('https://github.com/myorg/archived-repo');
  });
});
