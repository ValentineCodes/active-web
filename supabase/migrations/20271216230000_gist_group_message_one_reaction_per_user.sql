-- One emoji reaction per user per gist group message (replace on change, toggle off on same emoji).

DELETE FROM public.gist_group_message_emoji_reactions stale
WHERE stale.ctid NOT IN (
  SELECT DISTINCT ON (message_id, user_id) keep.ctid
  FROM public.gist_group_message_emoji_reactions keep
  ORDER BY keep.message_id, keep.user_id, keep.created_at DESC, keep.emoji
);

ALTER TABLE public.gist_group_message_emoji_reactions
  DROP CONSTRAINT gist_group_message_emoji_reactions_pkey;

ALTER TABLE public.gist_group_message_emoji_reactions
  ADD PRIMARY KEY (message_id, user_id);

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
  v_cutoff timestamptz;
BEGIN
  IF v_emoji = '' OR char_length(v_emoji) > 32 THEN
    RAISE EXCEPTION 'invalid emoji' USING errcode = '22023';
  END IF;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF NOT public.gist_group_active_member(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  v_cutoff := public.gist_group_viewer_message_cutoff_at(v_conversation_id, v_user_id);
  IF v_cutoff IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.gist_group_messages m
    WHERE m.id = p_message_id AND m.created_at > v_cutoff
  ) THEN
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
  VALUES (p_message_id, v_user_id, v_emoji)
  ON CONFLICT (message_id, user_id) DO UPDATE
    SET emoji = EXCLUDED.emoji,
        created_at = now();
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
  v_cutoff timestamptz;
BEGIN
  v_emoji := CASE p_reaction
    WHEN 'like'::public.gist_viewer_reaction THEN '👍'
    WHEN 'dislike'::public.gist_viewer_reaction THEN '👎'
  END;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF NOT public.gist_group_active_member(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  v_cutoff := public.gist_group_viewer_message_cutoff_at(v_conversation_id, v_user_id);
  IF v_cutoff IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.gist_group_messages m
    WHERE m.id = p_message_id AND m.created_at > v_cutoff
  ) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  DELETE FROM public.gist_group_message_emoji_reactions r
  WHERE r.message_id = p_message_id
    AND r.user_id = v_user_id;

  INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji)
  VALUES (p_message_id, v_user_id, v_emoji);
END;
$$;