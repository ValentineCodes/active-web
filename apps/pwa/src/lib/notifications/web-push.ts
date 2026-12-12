import { supabase } from '@/lib/supabase/client';

const FIRST_WEB_PUSH_PERMISSION_PROMPT_KEY = 'active/web_push_first_permission_prompt';

export type WebPushPermissionState = {
  granted: boolean;
  canAskAgain: boolean;
  permission: NotificationPermission | 'unsupported';
};

export function readVapidPublicKey(): string | null {
  const key = import.meta.env.VITE_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function hasPushManagerApi(): boolean {
  if (typeof window === 'undefined') return false;
  if ('PushManager' in window) return true;
  return (
    typeof ServiceWorkerRegistration !== 'undefined' &&
    'pushManager' in ServiceWorkerRegistration.prototype
  );
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'serviceWorker' in navigator && 'Notification' in window && hasPushManagerApi();
}

export type WebPushStatusSnapshot = {
  supported: boolean;
  vapidConfigured: boolean;
  permission: NotificationPermission | 'unsupported';
  subscriptionActive: boolean;
};

export async function readWebPushStatus(): Promise<WebPushStatusSnapshot> {
  const vapidConfigured = Boolean(readVapidPublicKey());
  if (!isWebPushSupported()) {
    return {
      supported: false,
      vapidConfigured,
      permission: 'unsupported',
      subscriptionActive: false,
    };
  }

  let subscriptionActive = false;
  try {
    const registration = await navigator.serviceWorker.ready;
    subscriptionActive = (await registration.pushManager.getSubscription()) !== null;
  } catch {
    subscriptionActive = false;
  }

  return {
    supported: true,
    vapidConfigured,
    permission: Notification.permission,
    subscriptionActive,
  };
}

export async function readWebPushPermission(): Promise<WebPushPermissionState> {
  if (!isWebPushSupported()) {
    return { granted: false, canAskAgain: false, permission: 'unsupported' };
  }

  const permission = Notification.permission;
  return {
    granted: permission === 'granted',
    canAskAgain: permission !== 'denied',
    permission,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function subscriptionExpirationTime(sub: PushSubscription): string | null {
  const exp = sub.expirationTime;
  if (exp == null || !Number.isFinite(exp)) return null;
  return new Date(exp).toISOString();
}

async function persistPushSubscription(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  const endpoint = json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    throw new Error('Invalid push subscription');
  }

  const { error } = await supabase.rpc('upsert_web_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_expiration_time: subscriptionExpirationTime(sub),
    p_user_agent: navigator.userAgent,
  });

  if (error) throw error;
}

export type SyncWebPushMode = 'silent' | 'contextual' | 'user';

export function readWebPushFirstPermissionPromptShown(): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(FIRST_WEB_PUSH_PERMISSION_PROMPT_KEY) === '1';
}

export function markWebPushFirstPermissionPromptShown(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(FIRST_WEB_PUSH_PERMISSION_PROMPT_KEY, '1');
}

/**
 * User-initiated permission path: may call `Notification.requestPermission()` when
 * permission is still `default`. Silent mode never prompts.
 */
async function ensureNotificationPermissionForPush(
  mode: SyncWebPushMode,
): Promise<'granted' | 'denied' | 'skipped'> {
  const existing = await readWebPushPermission();
  if (existing.granted) return 'granted';

  if (mode === 'silent') return 'skipped';
  if (existing.permission === 'denied') return 'denied';

  const shouldPrompt =
    mode === 'user' || (mode === 'contextual' && existing.permission === 'default');

  if (!shouldPrompt) return 'skipped';

  const result = await Notification.requestPermission();
  return result === 'granted' ? 'granted' : 'denied';
}

/** One automatic browser permission prompt on first signed-in visit; never nags again. */
export async function runFirstVisitWebPushPermissionPrompt(): Promise<
  'registered' | 'skipped' | 'denied' | 'unsupported'
> {
  if (readWebPushFirstPermissionPromptShown()) {
    return 'skipped';
  }

  try {
    return await syncWebPushSubscription({ mode: 'user' });
  } finally {
    markWebPushFirstPermissionPromptShown();
  }
}

export function profilePushCategoriesEnabled(profile: {
  push_notifications_enabled: boolean;
  message_push_enabled: boolean;
  push_payments_wallet_enabled: boolean;
  push_calls_enabled: boolean;
  push_tips_reminders_enabled: boolean;
}): boolean {
  return (
    profile.push_notifications_enabled !== false ||
    profile.message_push_enabled !== false ||
    profile.push_payments_wallet_enabled !== false ||
    profile.push_calls_enabled !== false ||
    profile.push_tips_reminders_enabled !== false
  );
}

export async function syncWebPushSubscription({
  mode,
}: {
  mode: SyncWebPushMode;
}): Promise<'registered' | 'skipped' | 'denied' | 'unsupported'> {
  if (!isWebPushSupported()) return 'unsupported';

  const vapidPublicKey = readVapidPublicKey();
  if (!vapidPublicKey) return 'skipped';

  const permissionResult = await ensureNotificationPermissionForPush(mode);
  if (permissionResult === 'skipped') return 'skipped';
  if (permissionResult === 'denied') return 'denied';

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return 'skipped';

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select(
      'push_notifications_enabled, message_push_enabled, push_payments_wallet_enabled, push_calls_enabled, push_tips_reminders_enabled',
    )
    .eq('id', auth.user.id)
    .single();

  if (profileError || !profile) return 'skipped';

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    });
  }

  await persistPushSubscription(subscription);

  return 'registered';
}

export async function unregisterWebPushSubscription(): Promise<void> {
  if (!isWebPushSupported()) return;

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;

    const endpoint = subscription.endpoint;
    await supabase.rpc('delete_web_push_subscription', { p_endpoint: endpoint });
    await subscription.unsubscribe();
  } catch {
    await supabase.rpc('delete_my_web_push_subscriptions');
  }
}