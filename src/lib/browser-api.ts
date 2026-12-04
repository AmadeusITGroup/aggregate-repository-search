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
 * given URL's host. Chrome/Firefox restrict cross-origin fetches from
 * extension pages to hosts declared in the manifest; arbitrary user-supplied
 * links are requested as optional host permissions at runtime. No-op (always
 * allowed) outside an extension context, where normal browser CORS rules
 * apply instead. Fails closed: without a user action to show the prompt
 * (e.g. background sync), only already-granted hosts are allowed.
 */
export async function ensureHostPermission(url: string): Promise<boolean> {
  if (!isExtensionContext() || !browserAPI.permissions) return true;
  const { protocol, hostname } = new URL(url);
  // Firefox rejects ports in match patterns; a portless pattern matches every port.
  const origins = [`${protocol}//${hostname}/*`];
  try {
    // Must run before any await: Firefox only allows request() synchronously
    // within a user action. It resolves true without prompting if already granted.
    return await browserAPI.permissions.request({ origins });
  } catch {
    try {
      return await browserAPI.permissions.contains({ origins });
    } catch {
      return false;
    }
  }
}
