import { RankingStrategy } from '../src/lib/ranking-strategy';
import { RepositoriesCache } from '../src/lib/repositories-cache';
import { getSuggestions } from '../src/lib/search-engine';

test('is_empty', () => {
  const ranking_strategy = new RankingStrategy();
  expect(ranking_strategy.is_empty()).toBe(true);
});

test('suggestions_small', () => {
  const ranking_strategy = new RankingStrategy();
  const repositories_cache = new RepositoriesCache();

  repositories_cache.add('XXXOBE', 'CAT', 'https://cat/', 'C++');
  repositories_cache.add('XXXOBE', 'DOG', 'https://dog/', 'C++');

  for (let i = 0; i < 10; i++) {
    ranking_strategy.update('https://cat/');
  }

  for (let i = 0; i < 20; i++) {
    ranking_strategy.update('https://dog/');
  }

  const suggestions = getSuggestions('', ranking_strategy, repositories_cache, []);

  expect(suggestions[0].content).toBe('https://dog/');
  expect(suggestions[1].content).toBe('https://cat/');
});

test('suggestions_large', () => {
  const ranking_strategy = new RankingStrategy();
  const repositories_cache = new RepositoriesCache();

  repositories_cache.add('XXXOBE', 'ANT', 'https://ant/', 'C++');
  repositories_cache.add('XXXOBE', 'BUG', 'https://bug/', 'C++');
  repositories_cache.add('XXXOBE', 'CAT', 'https://cat/', 'C++');
  repositories_cache.add('XXXOBE', 'CROCODILE', 'https://crocodile/', 'C++');
  repositories_cache.add('XXXOBE', 'DOG', 'https://dog/', 'C++');
  repositories_cache.add('XXXOBE', 'PARROT', 'https://parrot/', 'C++');
  repositories_cache.add('XXXOBE', 'SNAKE', 'https://snake/', 'C++');
  repositories_cache.add('XXXOBE', 'TURTLE', 'https://turtle/', 'C++');

  for (let i = 0; i < 10; i++) {
    ranking_strategy.update('https://cat/');
  }
  for (let i = 0; i < 20; i++) {
    ranking_strategy.update('https://dog/');
  }
  for (let i = 0; i < 25; i++) {
    ranking_strategy.update('https://turtle/');
  }
  for (let i = 0; i < 10; i++) {
    ranking_strategy.update('https://crocodile/');
  }
  for (let i = 0; i < 20; i++) {
    ranking_strategy.update('https://parrot/');
  }
  for (let i = 0; i < 25; i++) {
    ranking_strategy.update('https://snake/');
  }
  for (let i = 0; i < 10; i++) {
    ranking_strategy.update('https://dog/');
  }

  const suggestions = getSuggestions('', ranking_strategy, repositories_cache, []);

  expect(suggestions[0].content).toBe('https://dog/'); // 30
  expect(suggestions[1].content).toBe('https://snake/'); // 25
  expect(suggestions[2].content).toBe('https://turtle/'); // 25
  expect(suggestions[3].content).toBe('https://parrot/'); // 20
  expect(suggestions[4].content).toBe('https://cat/'); // 10
  expect(suggestions[5].content).toBe('https://crocodile/'); // 10
});

test('pinned repos appear first regardless of ranking', () => {
  const ranking_strategy = new RankingStrategy();
  const repositories_cache = new RepositoriesCache();

  repositories_cache.add('ORG', 'HIGH', 'https://high/', 'Go');
  repositories_cache.add('ORG', 'LOW', 'https://low/', 'Go');
  repositories_cache.add('ORG', 'PINNED', 'https://pinned/', 'Go');

  for (let i = 0; i < 50; i++) ranking_strategy.update('https://high/');
  for (let i = 0; i < 10; i++) ranking_strategy.update('https://low/');
  for (let i = 0; i < 1; i++) ranking_strategy.update('https://pinned/');

  // Without pins, high is first
  const noPins = getSuggestions('', ranking_strategy, repositories_cache, []);
  expect(noPins[0].content).toBe('https://high/');

  // With pin on lowest-ranked repo, it jumps to first
  const withPins = getSuggestions(
    '',
    ranking_strategy,
    repositories_cache,
    [],
    ['https://pinned/']
  );
  expect(withPins[0].content).toBe('https://pinned/');
  expect(withPins[0].pinned).toBe(true);
  expect(withPins[1].content).toBe('https://high/');
  expect(withPins[1].pinned).toBe(false);
});

test('pinned flag is set correctly on search results', () => {
  const ranking_strategy = new RankingStrategy();
  const repositories_cache = new RepositoriesCache();

  repositories_cache.add('ORG', 'ALPHA', 'https://alpha/', 'JS');
  repositories_cache.add('ORG', 'BETA', 'https://beta/', 'JS');

  ranking_strategy.update('https://alpha/');
  ranking_strategy.update('https://beta/');

  const results = getSuggestions('', ranking_strategy, repositories_cache, [], ['https://beta/']);
  const alpha = results.find(r => r.content === 'https://alpha/');
  const beta = results.find(r => r.content === 'https://beta/');

  expect(beta?.pinned).toBe(true);
  expect(alpha?.pinned).toBe(false);
});

test('multiple pinned repos are sorted by ranking among themselves', () => {
  const ranking_strategy = new RankingStrategy();
  const repositories_cache = new RepositoriesCache();

  repositories_cache.add('ORG', 'A', 'https://a/', 'Go');
  repositories_cache.add('ORG', 'B', 'https://b/', 'Go');
  repositories_cache.add('ORG', 'C', 'https://c/', 'Go');

  for (let i = 0; i < 5; i++) ranking_strategy.update('https://a/');
  for (let i = 0; i < 20; i++) ranking_strategy.update('https://b/');
  for (let i = 0; i < 10; i++) ranking_strategy.update('https://c/');

  const results = getSuggestions(
    '',
    ranking_strategy,
    repositories_cache,
    [],
    ['https://a/', 'https://c/']
  );

  // Pinned repos first (c > a by ranking), then unpinned
  expect(results[0].content).toBe('https://c/');
  expect(results[0].pinned).toBe(true);
  expect(results[1].content).toBe('https://a/');
  expect(results[1].pinned).toBe(true);
  expect(results[2].content).toBe('https://b/');
  expect(results[2].pinned).toBe(false);
});

test('unpin restores normal ranking order', () => {
  const ranking_strategy = new RankingStrategy();
  const repositories_cache = new RepositoriesCache();

  repositories_cache.add('ORG', 'HIGH', 'https://high/', 'Go');
  repositories_cache.add('ORG', 'NEVER_CLICKED', 'https://never/', 'Go');

  for (let i = 0; i < 30; i++) ranking_strategy.update('https://high/');
  // https://never/ has UCB = 0 (never clicked)

  // Pin the never-clicked repo — it appears first
  const pinned = getSuggestions('', ranking_strategy, repositories_cache, [], ['https://never/']);
  expect(pinned[0].content).toBe('https://never/');
  expect(pinned[0].pinned).toBe(true);

  // Unpin (pass empty array) — normal order restored, never-clicked goes last
  const unpinned = getSuggestions('', ranking_strategy, repositories_cache, [], []);
  expect(unpinned[0].content).toBe('https://high/');
  expect(unpinned[0].pinned).toBe(false);
  expect(unpinned[1].content).toBe('https://never/');
  expect(unpinned[1].pinned).toBe(false);
});
