/** Whether `url` is safe to navigate to (http/https only), rejecting `javascript:`, `chrome:`, `file:`, etc. */
export function isSafeRepoUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
