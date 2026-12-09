/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope;

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Map tiles, glyphs and sprites: whatever was viewed once stays available offline.
registerRoute(
  // Base map, relief and trail tiles: kept for two months so viewed areas work offline.
  ({ url }) =>
    url.origin === 'https://tiles.openfreemap.org' ||
    url.origin === 'https://tile.waymarkedtrails.org' ||
    url.href.startsWith('https://s3.amazonaws.com/elevation-tiles-prod/'),
  new CacheFirst({
    cacheName: 'map-tiles',
    plugins: [new ExpirationPlugin({ maxEntries: 6000, maxAgeSeconds: 60 * 24 * 3600 })],
  }),
);

// City tree tiles change once a month.
registerRoute(
  ({ url }) => url.pathname.includes('/build-data/trees/'),
  new StaleWhileRevalidate({ cacheName: 'city-trees' }),
);

registerRoute(
  // Open-Meteo, my mist weather API and DWD warnings: fresh when online, last answer offline.
  ({ url }) =>
    url.origin === 'https://api.open-meteo.com' ||
    url.origin === 'https://api.brightsky.dev' ||
    (url.hostname.endsWith('.workers.dev') && url.pathname.startsWith('/api/v1/')),
  new NetworkFirst({
    cacheName: 'weather',
    networkTimeoutSeconds: 5,
    plugins: [new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 2 * 24 * 3600 })],
  }),
);

// Notifications from the scheduled jobs (Friday digest and alerts).
self.addEventListener('push', (event) => {
  const data = (() => {
    try {
      return event.data?.json() ?? {};
    } catch {
      return { title: event.data?.text() };
    }
  })() as { title?: string; body?: string; url?: string };
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'Natur', {
      body: data.body,
      icon: 'icons/icon-192.png',
      data: { url: data.url ?? './' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (open) {
        void open.navigate(url);
        return open.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
