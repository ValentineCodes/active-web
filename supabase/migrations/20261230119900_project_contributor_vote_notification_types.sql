ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_vote_requested';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_vote_passed';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_vote_failed';