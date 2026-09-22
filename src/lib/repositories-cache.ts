import type { RepositoryProp } from '../types';

export class RepositoriesCache {
  private repositories: RepositoryProp[] = [];

  update(repositories: RepositoryProp[]): void {
    this.repositories = repositories;
  }

  get_repositories(): RepositoryProp[] {
    return this.repositories;
  }

  add(
    org: string,
    name: string,
    url: string,
    language: string,
    fork?: boolean,
    archived?: boolean
  ): void {
    const lowerCaseOrg = org.toLowerCase();
    const lowerCaseName = name.toLowerCase();
    if (language != null) {
      language = language.toLowerCase();
    }
    if (!this.repositories.some(repo => repo.org === org && repo.name === name)) {
      this.repositories.push({
        preference: 0,
        name,
        lowerCaseName,
        org,
        lowerCaseOrg,
        url,
        language,
        fork,
        archived,
      });
    }
  }

  length(): number {
    return this.repositories.length;
  }

  get_number_of_orgs(): number {
    return new Set(this.repositories.map(r => r.org)).size;
  }

  get_list_of_domain(): string[] {
    return [...new Set(this.repositories.map(r => new URL(r.url).hostname))];
  }

  has(url: string): boolean {
    return this.repositories.some(r => r.url === url);
  }

  searchByOrgAndName(org: string, repoName: string): RepositoryProp[] {
    if (!repoName) return this.repositories.filter(r => r.lowerCaseOrg.includes(org));
    return this.repositories.filter(
      r => r.lowerCaseOrg.includes(org) && r.lowerCaseName.includes(repoName)
    );
  }

  searchByOrgAndRepoNameAndLanguage(
    org: string,
    repoName: string,
    language: string
  ): RepositoryProp[] {
    return this.repositories.filter(r => {
      if (!r.lowerCaseOrg.includes(org)) return false;
      if (!r.language?.includes(language)) return false;
      if (repoName && !r.lowerCaseName.includes(repoName)) return false;
      return true;
    });
  }

  searchByLanguageAndName(language: string, repoName: string): RepositoryProp[] {
    return this.repositories.filter(r => {
      if (!r.language?.includes(language)) return false;
      if (repoName && !r.lowerCaseName.includes(repoName)) return false;
      return true;
    });
  }

  searchByName(repoName: string): RepositoryProp[] {
    return this.repositories.filter(r => r.lowerCaseName.includes(repoName));
  }
}
