'use client';

import { useWebPushBridge } from '@/features/notifications/use-web-push-bridge';

/** Mounts web push subscription sync and notification-click routing for signed-in sessions. */
export function WebPushBridge() {
  useWebPushBridge();
  return null;
}