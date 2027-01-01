-- More feels for gists.
ALTER TYPE public.gist_post_feel ADD VALUE IF NOT EXISTS 'happy';
ALTER TYPE public.gist_post_feel ADD VALUE IF NOT EXISTS 'celebrate';
ALTER TYPE public.gist_post_feel ADD VALUE IF NOT EXISTS 'thinking';
ALTER TYPE public.gist_post_feel ADD VALUE IF NOT EXISTS 'sad';
ALTER TYPE public.gist_post_feel ADD VALUE IF NOT EXISTS 'crying';
ALTER TYPE public.gist_post_feel ADD VALUE IF NOT EXISTS 'scared';
