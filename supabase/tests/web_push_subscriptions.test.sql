BEGIN;
SELECT plan(4);

SELECT has_table('public', 'web_push_subscriptions', 'web_push_subscriptions table exists');

SELECT has_function(
  'public',
  'upsert_web_push_subscription',
  ARRAY['text', 'text', 'text', 'timestamp with time zone', 'text'],
  'upsert_web_push_subscription exists'
);

SELECT has_function(
  'public',
  'deliver_web_push',
  ARRAY[
    'uuid', 'text', 'text', 'text', 'public.notification_type',
    'uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'jsonb'
  ],
  'deliver_web_push exists'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'set_notification_preferences'
  ),
  'set_notification_preferences still present after web push migration'
);

SELECT finish();
ROLLBACK;