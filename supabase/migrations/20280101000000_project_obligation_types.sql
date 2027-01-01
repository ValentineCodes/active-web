-- New enum values for obligation-specific project funding.
-- Separate file: a new enum value cannot be used in the transaction that adds it.

ALTER TYPE public.wallet_transaction_type ADD VALUE IF NOT EXISTS 'project_commitment';
ALTER TYPE public.wallet_transaction_type ADD VALUE IF NOT EXISTS 'project_release';
ALTER TYPE public.wallet_transaction_type ADD VALUE IF NOT EXISTS 'project_settlement';

ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_offer_received';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_funding_opened';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_funding_reached';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_funding_expired';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_work_update';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_vote_reminder';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_membership';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_closed';
