/* eslint-disable @typescript-eslint/no-explicit-any */
const isFirefox = typeof globalThis !== 'undefined' && 'browser' in globalThis;

export let browserAPI: any;

if (typeof globalThis !== 'undefined') {
  if (isFirefox) {
    browserAPI = (globalThis as any).browser;
  } else if ('chrome' in globalThis && (globalThis as any).chrome?.runtime) {
    browserAPI = (globalThis as any).chrome;
  } else {
    // Fallback for dev outside extension context
    browserAPI = null;
  }
}

export function isExtensionContext(): boolean {
  return browserAPI !== null && browserAPI !== undefined;
}

/**
 * Ensures the extension has (or is granted) host permission to fetch the
 * given URL's origin. Chrome/Firefox restrict cross-origin fetches from
 * extension pages to hosts declared in the manifest; arbitrary user-supplied
 * links are requested as optional host permissions at runtime. No-op (always
 * allowed) outside an extension context, where normal browser CORS rules
 * apply instead.
 */
export async function ensureHostPermission(url: string): Promise<boolean> {
  if (!isExtensionContext() || !browserAPI.permissions) return true;
  const origin = `${new URL(url).origin}/*`;
  try {
    const granted = await browserAPI.permissions.contains({ origins: [origin] });
    if (granted) return true;
    return await browserAPI.permissions.request({ origins: [origin] });
  } catch {
    // permissions API unavailable/blocked — let the fetch attempt proceed
    // and surface any resulting network error instead.
    return true;
  }
}
