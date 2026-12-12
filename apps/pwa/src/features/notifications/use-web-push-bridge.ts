'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { useRouter } from '@/lib/navigation';
import { resolveNotificationHrefFromPushDataForOpen } from '@/features/notifications/push-navigation';
import {
  readWebPushFirstPermissionPromptShown,
  runFirstVisitWebPushPermissionPrompt,
  syncWebPushSubscription,
  unregisterWebPushSubscription,
} from '@/lib/notifications/web-push';
import { queryKeys } from '@/lib/query/keys';

export const WEB_PUSH_NOTIFICATION_CLICK = 'WEB_PUSH_NOTIFICATION_CLICK' as const;
export const WEB_PUSH_RECEIVED = 'WEB_PUSH_RECEIVED' as const;

type ServiceWorkerPushMessage =
  | {
      type: typeof WEB_PUSH_NOTIFICATION_CLICK;
      data: Record<string, unknown>;
    }
  | {
      type: typeof WEB_PUSH_RECEIVED;
      data: Record<string, unknown>;
    }
  | { type: 'SKIP_WAITING' };

function isPushClickMessage(data: unknown): data is {
  type: typeof WEB_PUSH_NOTIFICATION_CLICK;
  data: Record<string, unknown>;
} {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const message = data as Record<string, unknown>;
  return (
    message.type === WEB_PUSH_NOTIFICATION_CLICK &&
    message.data !== null &&
    typeof message.data === 'object' &&
    !Array.isArray(message.data)
  );
}

export function useWebPushBridge() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pendingHrefRef = useRef<string | null>(null);

  const refreshInbox = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.notificationInbox });
    void queryClient.invalidateQueries({ queryKey: queryKeys.notificationUnreadCount });
  }, [queryClient]);

  const refreshWalletAfterWithdrawalAlert = useCallback(
    (data: Record<string, unknown>) => {
      const type = data.type;
      if (typeof type !== 'string') return;
      if (
        type !== 'withdrawal_submitted' &&
        type !== 'withdrawal_processing' &&
        type !== 'withdrawal_successful' &&
        type !== 'withdrawal_failed'
      ) {
        return;
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletActivity });
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletWithdrawals });
    },
    [queryClient],
  );

  const navigateFromPush = useCallback(
    (href: string) => {
      router.push(href);
    },
    [router],
  );

  const openPushData = useCallback(
    (data: Record<string, unknown>) => {
      refreshInbox();
      refreshWalletAfterWithdrawalAlert(data);
      void resolveNotificationHrefFromPushDataForOpen(queryClient, data).then((href) => {
        if (href) navigateFromPush(href);
      });
    },
    [navigateFromPush, queryClient, refreshInbox, refreshWalletAfterWithdrawalAlert],
  );

  useEffect(() => {
    if (pendingHrefRef.current) {
      const href = pendingHrefRef.current;
      pendingHrefRef.current = null;
      router.push(href);
    }
  }, [router]);

  useEffect(() => {
    const bootstrapPush = async () => {
      if (!readWebPushFirstPermissionPromptShown()) {
        await runFirstVisitWebPushPermissionPrompt();
        return;
      }
      await syncWebPushSubscription({ mode: 'silent' });
    };

    void bootstrapPush();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncWebPushSubscription({ mode: 'silent' });
      }
    };

    const onControllerChange = () => {
      void syncWebPushSubscription({ mode: 'silent' });
    };

    const onMessage = (event: MessageEvent<ServiceWorkerPushMessage>) => {
      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === WEB_PUSH_RECEIVED) {
        refreshInbox();
        refreshWalletAfterWithdrawalAlert(payload.data);
        return;
      }
      if (!isPushClickMessage(payload)) return;
      openPushData(payload.data);
    };

    document.addEventListener('visibilitychange', onVisibility);
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);
    navigator.serviceWorker?.addEventListener('message', onMessage);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [openPushData]);

  return {
    syncWebPushSubscription,
    unregisterWebPushSubscription,
    openPushData,
  };
}