-- Enum values for read-only gist group chat block (must commit before use in a follow-up migration).

ALTER TYPE public.gist_chat_member_status ADD VALUE IF NOT EXISTS 'blocked';
ALTER TYPE public.gist_chat_viewer_membership ADD VALUE IF NOT EXISTS 'blocked';