import { RepositoriesCache } from './repositories-cache';
import { browserAPI } from './browser-api';
import { RankingStrategy } from './ranking-strategy';
import { StorageManager } from './storage-manager';
import { STORAGE_KEYS } from './storage-keys';
import { escapeOmniboxXml, getSuggestions, toSuggestion } from './search-engine';
import { isSafeRepoUrl } from './url-safety';
import { DEFAULT_SYNC_INTERVAL_HOURS, syncAllLinkedSources } from './sync-linked-sources';
import { syncProviderOrgs } from './sync-provider-orgs';
import { PROVIDERS } from './providers';
import type {
  RepositoryProp,
  SerializedRankingStrategyProp,
  PinnedRepo,
  LinkedSource,
} from '../types';

const repositories_cache = new RepositoriesCache();
const ranking_strategy = new RankingStrategy();
let favorite_orgs: string[] = [];
let pinned_repos: PinnedRepo[] = [];
let keepAliveInterval: ReturnType<typeof setInterval> | null = null;

/** Alarm name used to periodically sync linked sources and auto-sync-enabled organizations. */
const AUTO_SYNC_ALARM = 'auto-sync';

// Chrome parses omnibox descriptions as XML; Firefox (the only one exposing
// runtime.getBrowserInfo) displays them as plain text, so must not escape.
const omniboxParsesXml = typeof browserAPI.runtime.getBrowserInfo !== 'function';

// Initialize the extension state
async function initializeExtension() {
  console.debug('Initializing extension...');
  try {
    // Load repositories cache
    const cachedRepos = await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE);
    repositories_cache.update(cachedRepos);
    console.debug('Loaded repositories cache:', repositories_cache.length(), 'items');
  } catch (error) {
    console.debug('No existing repositories cache found, using empty instance', error);
  }

  try {
    // Load ranking strategy
    const cachedStrategy = await StorageManager.load(STORAGE_KEYS.RANKING_STRATEGY);
    ranking_strategy.import(cachedStrategy);
    console.debug('Loaded ranking strategy');
  } catch (error) {
    console.debug('No existing ranking strategy found, using default instance', error);
  }

  try {
    // Load favorite organizations
    const f_orgs = await StorageManager.load(STORAGE_KEYS.FAVORITE_ORGS);
    favorite_orgs = f_orgs;
    console.debug('Loaded favorite organizations:', favorite_orgs.length, 'items');
  } catch (error) {
    console.debug('No favorite organizations found, using empty set', error);
    favorite_orgs = [];
  }

  try {
    const cached = await StorageManager.load(STORAGE_KEYS.PINNED_REPOS);
    // Backward compat: migrate old string[] format to PinnedRepo[]
    if (Array.isArray(cached) && cached.length > 0 && typeof cached[0] === 'string') {
      const now = Date.now();
      pinned_repos = (cached as unknown as string[]).map(url => ({ url, pinnedAt: now }));
      await StorageManager.save(STORAGE_KEYS.PINNED_REPOS, pinned_repos);
    } else {
      pinned_repos = cached;
    }
    console.debug('Loaded pinned repositories:', pinned_repos.length, 'items');
  } catch (error) {
    console.debug('No pinned repositories found, using empty set', error);
    pinned_repos = [];
  }
  // Start keep-alive mechanism
  startKeepAlive();
  // Idempotent: only touches the alarm when missing or its period changed,
  // so this is safe to call on every service worker wake-up.
  await scheduleAutoSyncAlarm();
}

/**
 * (Re)schedules the periodic background auto-sync (linked sources +
 * auto-sync-enabled provider organizations) based on the user-configured interval (default
 * `DEFAULT_SYNC_INTERVAL_HOURS`). Safe to call on every service worker
 * wake-up: `alarms.create()` unconditionally resets an alarm's countdown,
 * so this only calls it when no alarm exists yet or the configured period
 * actually changed — otherwise every incidental wake (message, other alarm,
 * etc.) would keep postponing sync.
 */
async function scheduleAutoSyncAlarm(): Promise<void> {
  if (!browserAPI?.alarms) return; // dev context outside the extension, or unsupported browser
  const hours = await StorageManager.load(
    STORAGE_KEYS.AUTO_SYNC_INTERVAL_HOURS,
    DEFAULT_SYNC_INTERVAL_HOURS
  );
  const periodInMinutes = Math.max(1, hours) * 60;
  const existing = await browserAPI.alarms.get(AUTO_SYNC_ALARM);
  if (existing && existing.periodInMinutes === periodInMinutes) {
    return;
  }
  await browserAPI.alarms.create(AUTO_SYNC_ALARM, { periodInMinutes });
}

/**
 * Syncs every linked source and persists the results, refreshing the
 * in-memory repositories cache directly (rather than relying on the
 * `UPDATE_REPOSITORIES_CACHE` self-message, unnecessary from within the
 * background script itself). Triggered by the periodic alarm and on
 * extension startup/install; `trigger` is only used for logging.
 */
async function runLinkedSourcesSync(trigger: string): Promise<void> {
  let sources: LinkedSource[];
  try {
    sources = await StorageManager.load(STORAGE_KEYS.LINKED_SOURCES, []);
  } catch (error) {
    console.debug('Could not load linked sources for sync', error);
    return;
  }
  if (sources.length === 0) return;

  console.debug(`Syncing ${sources.length} linked source(s) (trigger: ${trigger})`);
  const { updatedSources, errors } = await syncAllLinkedSources(sources);
  await StorageManager.save(STORAGE_KEYS.LINKED_SOURCES, updatedSources);
  try {
    const cachedRepos = await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE);
    repositories_cache.update(cachedRepos);
  } catch (error) {
    console.debug('Could not refresh in-memory repositories cache after sync', error);
  }
  if (errors.length > 0) {
    console.debug('Linked sources sync errors:', errors);
  }
}

/**
 * Re-fetches every auto-sync-enabled organization for every provider
 * (public access only — the background script has no interactive login
 * session) and persists the results, refreshing the in-memory
 * repositories cache directly. Triggered by the periodic alarm and on
 * extension startup/install; `trigger` is only used for logging.
 */
async function runProviderOrgsSync(trigger: string): Promise<void> {
  let orgsByProvider: Partial<Record<string, string[]>>;
  try {
    orgsByProvider = await StorageManager.load(STORAGE_KEYS.AUTO_SYNC_ORGS, {});
  } catch (error) {
    console.debug('Could not load auto-sync organizations', error);
    return;
  }

  const errors: string[] = [];
  let syncedAny = false;
  for (const provider of PROVIDERS) {
    const orgs = orgsByProvider[provider.id] ?? [];
    if (orgs.length === 0) continue;
    console.debug(`Syncing ${orgs.length} ${provider.label} organization(s) (trigger: ${trigger})`);
    const result = await syncProviderOrgs(provider, orgs, null);
    errors.push(...result.errors);
    syncedAny = true;
  }
  if (!syncedAny) return;

  try {
    const cachedRepos = await StorageManager.load(STORAGE_KEYS.REPOSITORIES_CACHE);
    repositories_cache.update(cachedRepos);
  } catch (error) {
    console.debug('Could not refresh in-memory repositories cache after org sync', error);
  }
  if (errors.length > 0) {
    console.debug('Provider organizations sync errors:', errors);
  }
}

/** Runs both auto-sync sources (linked sources + provider organizations) for a given trigger. */
async function runAutoSync(trigger: string): Promise<void> {
  await runLinkedSourcesSync(trigger);
  await runProviderOrgsSync(trigger);
}

function pinnedUrls(): string[] {
  return pinned_repos.map(p => p.url);
}

// Keep-alive mechanism to prevent service worker termination
function startKeepAlive() {
  if (keepAliveInterval) {
    clearInterval(keepAliveInterval);
  }

  // Ping every 4 minutes (240 seconds) to stay alive
  keepAliveInterval = setInterval(() => {
    console.debug('Keep-alive ping');
    // Multiple lightweight operations to keep the service worker active
    Promise.all([
      browserAPI.runtime.getPlatformInfo(),
      browserAPI.storage.local.get('keepAlive'),
      browserAPI.storage.local.set({ keepAlive: Date.now() }),
    ])
      .then(() => {
        console.debug('Service worker still active');
      })
      .catch((error: unknown) => {
        console.debug('Keep-alive error:', error);
        // If keep-alive fails, try to reinitialize
        initializeExtension();
      });
  }, 240000); // 4 minutes
}

// Stop keep-alive when suspending
function stopKeepAlive() {
  if (keepAliveInterval) {
    clearInterval(keepAliveInterval);
    keepAliveInterval = null;
  }
}

// Handle extension startup/installation. Auto-sync is triggered here
// specifically (not from the unconditional module-load `initializeExtension()`
// call below), since a MV3 service worker can be evicted/respawned for many
// unrelated reasons (messages, alarms, ...) and we only want an actual sync
// on genuine browser startup/install, not on every incidental wake-up.
browserAPI.runtime.onStartup.addListener(async () => {
  console.debug('Extension startup');
  await initializeExtension();
  runAutoSync('startup');
});

browserAPI.runtime.onInstalled.addListener(async () => {
  console.debug('Extension installed/updated');
  await initializeExtension();
  runAutoSync('install');
});

// Fires when the scheduled auto-sync alarm goes off.
browserAPI.alarms?.onAlarm.addListener((alarm: { name: string }) => {
  if (alarm.name === AUTO_SYNC_ALARM) {
    runAutoSync('alarm');
  }
});

// Initialize immediately when script loads
initializeExtension();

browserAPI.runtime.onSuspend.addListener(function () {
  console.debug('onSuspend - saving state and stopping keep-alive');
  StorageManager.save(STORAGE_KEYS.RANKING_STRATEGY, ranking_strategy.export());
  stopKeepAlive();
});

// Listen for messages from other parts of the extension (options page, popup, etc.)
browserAPI.runtime.onMessage.addListener(
  (
    message: {
      type: string;
      data?: unknown;
      query?: string;
      url?: string;
      urls?: string[];
      maxSuggestions?: number;
    },
    _sender: unknown,
    sendResponse: (response?: unknown) => void
  ) => {
    // Ensure we're initialized when receiving messages
    ensureInitialized().then(async () => {
      if (message && message.type === 'UPDATE_REPOSITORIES_CACHE') {
        repositories_cache.update(message.data as Array<RepositoryProp>);
      } else if (message && message.type === 'RESCHEDULE_AUTO_SYNC') {
        await scheduleAutoSyncAlarm();
      } else if (message && message.type === 'UPDATE_RANKING_STRATEGY') {
        ranking_strategy.import(message.data as SerializedRankingStrategyProp);
      } else if (message && message.type === 'UPDATE_FAVORITE_ORGS') {
        favorite_orgs = message.data as string[];
      } else if (message && message.type === 'UPDATE_PINNED_REPOS') {
        pinned_repos = message.data as PinnedRepo[];
      } else if (message && message.type === 'TOGGLE_PIN') {
        const url = message.url as string;
        const idx = pinned_repos.findIndex(p => p.url === url);
        if (idx >= 0) {
          pinned_repos.splice(idx, 1);
        } else {
          pinned_repos.push({ url, pinnedAt: Date.now() });
        }
        await StorageManager.save(STORAGE_KEYS.PINNED_REPOS, pinned_repos);
        sendResponse({ pinned: idx < 0 });
        return;
      } else if (message && message.type === 'GET_PINNED_SUGGESTIONS') {
        if (pinned_repos.length === 0) {
          sendResponse({ suggestions: [] });
          return;
        }
        const repoByUrl = new Map(repositories_cache.get_repositories().map(r => [r.url, r]));
        const suggestions = pinned_repos
          .map(p => repoByUrl.get(p.url))
          .filter((r): r is RepositoryProp => !!r)
          .map(item => toSuggestion(item, true));
        sendResponse({ suggestions });
        return;
      } else if (message && message.type === 'REORDER_PINNED_REPOS') {
        const orderedUrls = message.urls as string[];
        const byUrl = new Map(pinned_repos.map(p => [p.url, p]));
        pinned_repos = orderedUrls.map(url => byUrl.get(url)).filter((p): p is PinnedRepo => !!p);
        await StorageManager.save(STORAGE_KEYS.PINNED_REPOS, pinned_repos);
        sendResponse({ success: true });
        return;
      } else if (message && message.type === 'GET_REPO_COUNT') {
        sendResponse({ count: repositories_cache.length() });
        return;
      } else if (message && message.type === 'GET_FILTER_OPTIONS') {
        const repos = repositories_cache.get_repositories();
        const orgs = [...new Set(repos.map(r => r.org))].sort();
        const languages = [
          ...new Set(repos.map(r => r.language).filter(l => l && l !== '')),
        ].sort();
        sendResponse({ orgs, languages });
        return;
      } else if (message && message.type === 'POPUP_SEARCH') {
        const suggestions = getSuggestions(
          message.query || '',
          ranking_strategy,
          repositories_cache,
          favorite_orgs,
          pinnedUrls(),
          message.maxSuggestions
        );
        sendResponse({ suggestions });
        return;
      } else if (message && message.type === 'POPUP_SELECT') {
        if (message.url && repositories_cache.has(message.url)) {
          ranking_strategy.update(message.url);
          StorageManager.save(STORAGE_KEYS.RANKING_STRATEGY, ranking_strategy.export());
        }
      }

      // Reset keep-alive timer on activity
      if (keepAliveInterval) {
        startKeepAlive();
      }
    });

    // Return true to indicate we will send a response asynchronously
    return true;
  }
);

// Ensure state is initialized before handling omnibox events
function ensureInitialized(): Promise<void> {
  if (repositories_cache.get_repositories().length === 0) {
    return initializeExtension();
  }
  return Promise.resolve();
}

browserAPI.omnibox.onInputStarted.addListener(async () => {
  await ensureInitialized();
  browserAPI.omnibox.setDefaultSuggestion({
    description: `Search repositories (${repositories_cache.get_repositories().length} indexed): e.g. "repo-name" | "org:xdlc lang:java repo-name"`,
  });
});

browserAPI.omnibox.onInputChanged.addListener(
  async (
    text: string,
    addSuggestions: (suggestions: Array<{ description: string; content: string }>) => void
  ) => {
    await ensureInitialized();
    return new Promise(resolve => {
      const suggestions = getSuggestions(
        text.trim(),
        ranking_strategy,
        repositories_cache,
        favorite_orgs,
        pinnedUrls()
      );
      return resolve(
        addSuggestions(
          omniboxParsesXml
            ? suggestions.map(s => ({ ...s, description: escapeOmniboxXml(s.description) }))
            : suggestions
        )
      );
    });
  }
);

// Try to set the popup programmatically (needed for Firefox where default_popup
// in the manifest may not work). If setPopup fails, onClicked serves as fallback.
try {
  browserAPI.action.setPopup({ popup: 'out/popup.html' });
} catch {
  console.debug('action.setPopup not available, using onClicked fallback');
}

// Fallback: onClicked only fires when no popup is set.
// On Chrome with default_popup, this never fires.
// On Firefox if setPopup failed, this opens the options page instead.
browserAPI.action.onClicked.addListener(() => {
  browserAPI.runtime.openOptionsPage();
});

// Keyboard shortcut handler — openPopup() must be called synchronously
// to preserve the user-gesture context (no await before it).
browserAPI.commands.onCommand.addListener((command: string) => {
  if (command === 'open-popup') {
    browserAPI.action.openPopup();
  }
});

// Open the page based on how the user clicks on a suggestion.
browserAPI.omnibox.onInputEntered.addListener(async (url: string, disposition: string) => {
  await ensureInitialized();
  if (repositories_cache.has(url) && isSafeRepoUrl(url)) {
    ranking_strategy.update(url);
    StorageManager.save(STORAGE_KEYS.RANKING_STRATEGY, ranking_strategy.export());
    switch (disposition) {
      case 'currentTab':
        browserAPI.tabs.update({ url });
        break;
      case 'newForegroundTab':
        browserAPI.tabs.create({ url });
        break;
      case 'newBackgroundTab':
        browserAPI.tabs.create({ url, active: false });
        break;
    }
  }
});
