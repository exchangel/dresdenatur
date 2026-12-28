import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages cannot send headers, so the policy goes into a meta tag. It is only added to the
// production build because the dev server needs inline scripts and a websocket.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  [
    "connect-src 'self'",
    'https://tiles.openfreemap.org',
    'https://mist-push.leventb151.workers.dev',
    'https://api.open-meteo.com',
    'https://api.brightsky.dev',
    'https://api.openrouteservice.org',
    'https://brouter.de',
    'https://api.github.com',
    'https://gist.githubusercontent.com',
    'https://api.inaturalist.org',
    'https://s3.amazonaws.com',
    'https://tile.waymarkedtrails.org',
  ].join(' '),
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      ),
  };
}

export default defineConfig({
  base: '/dresdenatur/',
  plugins: [
    preact(),
    csp(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: null,
      registerType: 'autoUpdate',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2,json}'],
        // City tree tiles are cached when viewed, not up front.
        globIgnores: ['build-data/trees/*.json'],
        maximumFileSizeToCacheInBytes: 6_000_000,
      },
      manifest: {
        name: 'dresdenatur',
        short_name: 'dresdenatur',
        description: 'Seasonal nature around Dresden and Saxon Switzerland.',
        lang: 'en',
        start_url: '/dresdenatur/',
        scope: '/dresdenatur/',
        display: 'standalone',
        background_color: '#F7FAF5',
        theme_color: '#2E6A44',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // No data: URLs, so the CSP can stay at font-src 'self'.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
});
