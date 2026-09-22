import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

// `assetPrefix: '.'` is required for the packaged extension (pages are
// loaded from `chrome-extension://.../out/...` and need relative asset
// URLs), but it breaks client hydration under `next dev` (chunk/module URLs
// no longer match what the dev server expects, so React never attaches).
// Only apply the extension-specific settings for production builds, not
// for the dev server.
const nextConfig = (phase: string): NextConfig => {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    output: isDev ? undefined : 'export',
    basePath: '',
    assetPrefix: isDev ? undefined : '.',
    images: {
      unoptimized: true,
    },
    trailingSlash: false,
  };
};

export default nextConfig;
