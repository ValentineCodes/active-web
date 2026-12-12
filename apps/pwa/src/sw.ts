/// <reference lib="webworker" />

import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { NetworkOnly, Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: false,
  clientsClaim: false,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher:
        /^https?:\/\/(127\.0\.0\.1|localhost|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?\/.*$/i,
      handler: new NetworkOnly(),
    },
    {
      matcher: /^https:\/\/.*\.supabase\.co\/.*/i,
      handler: new NetworkOnly(),
    },
    {
      matcher: /^https:\/\/.*\.paystack\.(com|co)\/.*/i,
      handler: new NetworkOnly(),
    },
  ],
});

serwist.addEventListeners();

type PushPayload = {
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
};

function readPushPayload(event: PushEvent): PushPayload {
  if (!event.data) {
    return { title: 'Active', body: '', data: {} };
  }

  try {
    const parsed = event.data.json() as PushPayload;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : 'Active',
      body: typeof parsed.body === 'string' ? parsed.body : '',
      data:
        parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
          ? parsed.data
          : {},
    };
  } catch {
    return {
      title: 'Active',
      body: event.data.text(),
      data: {},
    };
  }
}

self.addEventListener('push', (event: PushEvent) => {
  const payload = readPushPayload(event);
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(payload.title ?? 'Active', {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        data: payload.data ?? {},
      });

      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if (!client.url.startsWith(self.location.origin)) continue;
        client.postMessage({
          type: 'WEB_PUSH_RECEIVED',
          data: payload.data ?? {},
        });
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();

  const data =
    event.notification.data && typeof event.notification.data === 'object'
      ? (event.notification.data as Record<string, unknown>)
      : {};

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (!client.url.startsWith(self.location.origin)) continue;
        void client.focus();
        client.postMessage({
          type: 'WEB_PUSH_NOTIFICATION_CLICK',
          data,
        });
        return;
      }

      return self.clients.openWindow(`${self.location.origin}/notifications`);
    }),
  );
});

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  const data = event.data as { type?: string } | null;
  if (data?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});
