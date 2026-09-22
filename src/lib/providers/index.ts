import { githubProvider } from './github';
import { gitlabProvider } from './gitlab';
import { codebergProvider } from './codeberg';
import type { Provider, ProviderId } from './types';

export const PROVIDERS: Provider[] = [githubProvider, gitlabProvider, codebergProvider];

export function getProvider(id: ProviderId): Provider {
  const provider = PROVIDERS.find(p => p.id === id);
  if (!provider) throw new Error(`Unknown provider: ${id}`);
  return provider;
}

export type {
  Provider,
  ProviderId,
  ProviderRepo,
  ProviderFetchResult,
  ProviderRateLimit,
} from './types';
