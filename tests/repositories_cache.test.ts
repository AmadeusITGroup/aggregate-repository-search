import { RepositoriesCache } from '../src/lib/repositories-cache';

test('searchByName', () => {
  const repositories_cache = new RepositoriesCache();
  expect(repositories_cache.length()).toBe(0);

  repositories_cache.add('GITHUB', 'GIF', 'https://giraffe/', 'C++');
  expect(repositories_cache.length()).toBe(1);

  const results = repositories_cache.searchByName('gif');
  expect(results).toHaveLength(1);
  expect(results[0].name).toBe('GIF');
  expect(results[0].org).toBe('GITHUB');
});

test('length', () => {
  const repositories_cache = new RepositoriesCache();
  repositories_cache.add('GITHUB', 'GIF', 'https://giraffe/', 'C++');
  repositories_cache.add('GITHUB', 'PNG', 'https://giraffe/', 'C++');
  expect(repositories_cache.length()).toBe(2);
});

test('lowerCase', () => {
  const repositories_cache = new RepositoriesCache();
  repositories_cache.add('GITHUB', 'GIF', 'https://giraffe/', 'C++');
  expect(repositories_cache.length()).toBe(1);
  expect(repositories_cache.get_repositories()[0].lowerCaseOrg).toBe('github');
  expect(repositories_cache.get_repositories()[0].lowerCaseName).toBe('gif');
});
