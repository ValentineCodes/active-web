'use client';

import { useCallback, useEffect, useState } from 'react';

import { useRouter } from '@/lib/navigation';

import { Checkbox } from '@/components/ui/Checkbox';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { FormFieldsSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  useUpdateNotificationPreferences,
  type NotificationPreferences,
} from '@/features/notifications/preferences';
import { useMyProfile } from '@/features/profile/api';
import {
  readWebPushStatus,
  syncWebPushSubscription,
  unregisterWebPushSubscription,
  type WebPushStatusSnapshot,
} from '@/lib/notifications/web-push';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

export function NotificationSettingsPage() {
  const router = useRouter();
  const profile = useMyProfile();
  const updatePrefs = useUpdateNotificationPreferences();

  if (showQuerySkeleton(profile)) {
    return (
      <Screen className="min-h-[100dvh]">
        <Header title="Notification settings" onBack={() => router.back()} />
        <div className="px-5 pt-4">
          <FormFieldsSkeleton rows={6} />
        </div>
      </Screen>
    );
  }

  if (!profile.data) {
    return (
      <Screen className="min-h-[100dvh]">
        <Header title="Notification settings" onBack={() => router.back()} />
        <EmptyState
          icon="notifications-outline"
          title="Settings unavailable"
          message="Go back and open this screen again when you are online."
          action={{ label: 'Go back', onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const prefs: NotificationPreferences = {
    requestsResponsesEnabled: profile.data.push_notifications_enabled,
    messagesEnabled: profile.data.message_push_enabled,
    paymentsWalletEnabled: profile.data.push_payments_wallet_enabled,
    callsEnabled: profile.data.push_calls_enabled,
    tipsRemindersEnabled: profile.data.push_tips_reminders_enabled,
  };

  const savePrefs = (patch: Partial<NotificationPreferences>) => {
    updatePrefs.mutate(
      { ...prefs, ...patch },
      {
        onSuccess: () => {
          void syncWebPushSubscription({ mode: 'silent' });
        },
      },
    );
  };

  return (
    <Screen className="min-h-[100dvh]">
      <Header title="Notification settings" onBack={() => router.back()} />
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pb-12 pt-2">
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-bold leading-7 text-ink">Choose what reaches you</h2>
          <p className="text-sm leading-5 text-muted">
            Important account and dispute updates.
          </p>
        </div>

        <NotificationPreferenceCard
          prefs={prefs}
          savePrefs={savePrefs}
          prefsPending={updatePrefs.isPending}
        />

        {updatePrefs.isError ? <InlineError error={updatePrefs.error} /> : null}
      </div>
    </Screen>
  );
}

function NotificationPreferenceCard({
  prefs,
  savePrefs,
  prefsPending,
}: {
  prefs: NotificationPreferences;
  savePrefs: (patch: Partial<NotificationPreferences>) => void;
  prefsPending: boolean;
}) {
  const [status, setStatus] = useState<WebPushStatusSnapshot | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    setStatus(await readWebPushStatus());
  }, []);

  useEffect(() => {
    void refreshStatus();
    void syncWebPushSubscription({ mode: 'silent' });
  }, [refreshStatus]);

  const pushEnabled =
    status?.supported === true &&
    status.permission === 'granted' &&
    status.subscriptionActive;

  const pushSwitchDisabled =
    pushBusy ||
    status === null ||
    !status?.supported ||
    status.permission === 'denied' ||
    status.permission === 'unsupported' ||
    !status?.vapidConfigured;

  const onPushToggle = (next: boolean) => {
    if (pushSwitchDisabled) return;
    setPushError(null);
    setPushBusy(true);
    void (async () => {
      try {
        if (next) {
          const result = await syncWebPushSubscription({ mode: 'user' });
          if (result !== 'registered') {
            setPushError("Couldn't enable push.");
          }
        } else {
          await unregisterWebPushSubscription();
        }
      } catch {
        setPushError("Couldn't enable push.");
      } finally {
        await refreshStatus();
        setPushBusy(false);
      }
    })();
  };

  const categoriesInteractive = pushEnabled && !prefsPending;

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-3xl border border-hairline bg-elevated">
        <PushNotificationsSwitchRow
          checked={pushEnabled}
          disabled={pushSwitchDisabled}
          onChange={onPushToggle}
        />
      <SettingsToggleRow
        label="Requests & responses"
        description="Offers, acceptances, and completion"
        checked={prefs.requestsResponsesEnabled}
        disabled={!categoriesInteractive}
        onChange={(next) => savePrefs({ requestsResponsesEnabled: next })}
        showDivider
      />
      <SettingsToggleRow
        label="Messages"
        description="New messages from people you're helping"
        checked={prefs.messagesEnabled}
        disabled={!categoriesInteractive}
        onChange={(next) => savePrefs({ messagesEnabled: next })}
        showDivider
      />
      <SettingsToggleRow
        label="Payments & wallet"
        description="Secured funds, payouts, and withdrawals"
        checked={prefs.paymentsWalletEnabled}
        disabled={!categoriesInteractive}
        onChange={(next) => savePrefs({ paymentsWalletEnabled: next })}
        showDivider
      />
      <SettingsToggleRow
        label="Calls"
        description="Missed call alerts"
        checked={prefs.callsEnabled}
        disabled={!categoriesInteractive}
        onChange={(next) => savePrefs({ callsEnabled: next })}
        showDivider
      />
      <SettingsToggleRow
        label="Tips & reminders"
        description="Helpful nudges from Active"
        checked={prefs.tipsRemindersEnabled}
        disabled={!categoriesInteractive}
        onChange={(next) => savePrefs({ tipsRemindersEnabled: next })}
        showDivider
      />
      </div>
      {pushError ? <InlineError message={pushError} /> : null}
    </div>
  );
}

function PushNotificationsSwitchRow({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex flex-row items-center gap-3 px-4 py-4">
      <span className="min-w-0 flex-1 text-sm font-semibold text-ink">Push notifications</span>
      <ToggleSwitch
        aria-label="Push notifications"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}

function SettingsToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange,
  showDivider,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  showDivider?: boolean;
}) {
  return (
    <>
      {showDivider ? <div className="mx-4 h-px bg-hairline" /> : null}
      <label className="flex flex-row items-center gap-3 px-4 py-4">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{label}</span>
          {description ? (
            <span className="block text-sm leading-5 text-muted">{description}</span>
          ) : null}
        </span>
        <Checkbox checked={checked} disabled={disabled} onCheckedChange={onChange} />
      </label>
    </>
  );
}