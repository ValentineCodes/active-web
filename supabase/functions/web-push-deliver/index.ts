import { createClient } from '@supabase/supabase-js';
import webpush from 'npm:web-push@3.6.7';

import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts';

type DeliverPayload = {
  recipient_user_id: string;
  title: string;
  body: string;
  url: string | null;
  type: string;
  request_id: string | null;
  response_id: string | null;
  payment_transition_id: string | null;
  wallet_ledger_id: string | null;
  related_user_id: string | null;
  metadata: Record<string, unknown> | null;
};

type WebPushSubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

function isDeliverPayload(value: unknown): value is DeliverPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.recipient_user_id === 'string' &&
    typeof row.title === 'string' &&
    typeof row.body === 'string' &&
    typeof row.type === 'string'
  );
}

function parseStatusCode(message: string): number | null {
  const match = /statusCode:\s*(\d+)/i.exec(message);
  if (!match) return null;
  const code = Number(match[1]);
  return Number.isFinite(code) ? code : null;
}

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  if (req.method !== 'POST') {
    return errorResponse('method not allowed', 405);
  }

  const deliverySecret = Deno.env.get('WEB_PUSH_DELIVERY_SECRET');
  const provided = req.headers.get('x-web-push-delivery-secret');
  if (!deliverySecret || provided !== deliverySecret) {
    return errorResponse('unauthorized', 401);
  }

  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@active.ng';

  if (!vapidPublic || !vapidPrivate) {
    return errorResponse('misconfigured vapid keys', 500);
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return errorResponse('invalid json', 400);
  }

  if (!isDeliverPayload(payload)) {
    return errorResponse('invalid payload', 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return errorResponse('misconfigured supabase', 500);
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  const { data: subs, error: subsError } = await supabase
    .from('web_push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', payload.recipient_user_id);

  if (subsError) {
    return errorResponse(subsError.message, 500);
  }

  const rows = (subs ?? []) as WebPushSubscriptionRow[];
  if (rows.length === 0) {
    return jsonResponse({ sent: 0, pruned: 0 });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const pushData = {
    url: payload.url,
    type: payload.type,
    request_id: payload.request_id,
    response_id: payload.response_id,
    payment_transition_id: payload.payment_transition_id,
    wallet_ledger_id: payload.wallet_ledger_id,
    related_user_id: payload.related_user_id,
    metadata: payload.metadata,
  };

  const notificationPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    data: pushData,
  });

  let sent = 0;
  const staleEndpoints: string[] = [];

  for (const row of rows) {
    const subscription = {
      endpoint: row.endpoint,
      keys: {
        p256dh: row.p256dh,
        auth: row.auth,
      },
    };

    try {
      await webpush.sendNotification(subscription, notificationPayload);
      sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = parseStatusCode(message);
      if (status === 404 || status === 410) {
        staleEndpoints.push(row.endpoint);
      }
    }
  }

  if (staleEndpoints.length > 0) {
    await supabase.rpc('prune_invalid_web_push_subscriptions', {
      p_endpoints: staleEndpoints,
    });
  }

  return jsonResponse({ sent, pruned: staleEndpoints.length });
});