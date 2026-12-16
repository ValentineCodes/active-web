-- Gist group chat message emoji reactions (synced per message / user / emoji).

CREATE TABLE public.gist_group_message_emoji_reactions (
  message_id uuid NOT NULL REFERENCES public.gist_group_messages (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji),
  CONSTRAINT gist_group_message_emoji_reactions_emoji_check CHECK (
    char_length(emoji) >= 1 AND char_length(emoji) <= 32
  )
);

CREATE INDEX gist_group_message_emoji_reactions_message_idx
  ON public.gist_group_message_emoji_reactions (message_id);

CREATE INDEX gist_group_message_emoji_reactions_user_created_idx
  ON public.gist_group_message_emoji_reactions (user_id, created_at DESC);

ALTER TABLE public.gist_group_message_emoji_reactions OWNER TO postgres;

ALTER TABLE public.gist_group_message_emoji_reactions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.gist_group_message_emoji_reactions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.gist_group_message_emoji_reactions TO service_role;

INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji, created_at)
SELECT
  r.message_id,
  r.user_id,
  CASE r.reaction
    WHEN 'like'::public.gist_viewer_reaction THEN '👍'
    WHEN 'dislike'::public.gist_viewer_reaction THEN '👎'
  END,
  r.created_at
FROM public.gist_group_message_reactions r;

DROP TABLE public.gist_group_message_reactions;

CREATE OR REPLACE FUNCTION public.gist_group_message_reactions_for_row(p_message_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', r.user_id,
        'reaction', r.emoji,
        'emoji', r.emoji,
        'created_at', r.created_at
      )
      ORDER BY r.created_at, r.emoji
    ),
    '[]'::jsonb
  )
  FROM public.gist_group_message_emoji_reactions r
  WHERE r.message_id = p_message_id;
$$;

CREATE OR REPLACE FUNCTION public.set_gist_group_message_emoji_reaction(
  p_message_id uuid,
  p_emoji text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_emoji text := btrim(p_emoji);
BEGIN
  IF v_emoji = '' OR char_length(v_emoji) > 32 THEN
    RAISE EXCEPTION 'invalid emoji' USING errcode = '22023';
  END IF;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF NOT public.gist_group_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  DELETE FROM public.gist_group_message_emoji_reactions r
  WHERE r.message_id = p_message_id
    AND r.user_id = v_user_id
    AND r.emoji = v_emoji;

  IF FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji)
  VALUES (p_message_id, v_user_id, v_emoji);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_gist_group_message_reaction(
  p_message_id uuid,
  p_reaction public.gist_viewer_reaction
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_emoji text;
BEGIN
  v_emoji := CASE p_reaction
    WHEN 'like'::public.gist_viewer_reaction THEN '👍'
    WHEN 'dislike'::public.gist_viewer_reaction THEN '👎'
  END;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF NOT public.gist_group_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  DELETE FROM public.gist_group_message_emoji_reactions r
  WHERE r.message_id = p_message_id
    AND r.user_id = v_user_id
    AND r.emoji IN ('👍', '👎')
    AND r.emoji IS DISTINCT FROM v_emoji;

  INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji)
  VALUES (p_message_id, v_user_id, v_emoji)
  ON CONFLICT (message_id, user_id, emoji) DO UPDATE
    SET created_at = excluded.created_at;
END;
$$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.gist_group_message_emoji_reactions;

REVOKE ALL ON FUNCTION public.set_gist_group_message_emoji_reaction(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_group_message_emoji_reaction(uuid, text) TO authenticated;