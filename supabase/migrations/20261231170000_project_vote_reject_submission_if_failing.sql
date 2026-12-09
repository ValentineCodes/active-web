-- Creator: finalize a failing open release-payment vote and send the submission back to the worker.

CREATE OR REPLACE FUNCTION public.reject_submission_for_failing_open_release_vote(
  p_proposal_id uuid,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_creator_id uuid;
  v_kind public.project_vote_proposal_kind;
  v_assignment_id uuid;
  v_submission_id uuid;
  v_project_id uuid;
  v_worker_id uuid;
  v_yes bigint;
  v_no bigint;
  v_note text := nullif(btrim(p_note), '');
  v_creator_name text;
  v_creator_first text;
  v_worker_name text;
  v_worker_first text;
  v_conversation_id uuid;
  v_message_id uuid;
  v_body text;
BEGIN
  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'note must be 500 characters or fewer' USING errcode = '22023';
  END IF;

  SELECT p.creator_id, vp.assignment_id, vp.kind, vp.submission_id, vp.project_id
  INTO v_creator_id, v_assignment_id, v_kind, v_submission_id, v_project_id
  FROM public.project_vote_proposals vp
  JOIN public.projects p ON p.id = vp.project_id
  WHERE vp.id = p_proposal_id
    AND vp.status = 'open'::public.project_vote_proposal_status
    AND now() < vp.closes_at;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found or closed' USING errcode = 'P0002';
  END IF;

  IF v_creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator may reject this submission' USING errcode = '55000';
  END IF;

  IF v_kind <> 'release_payment'::public.project_vote_proposal_kind THEN
    RAISE EXCEPTION 'this action only applies to release-payment votes' USING errcode = '55000';
  END IF;

  IF v_submission_id IS NULL THEN
    RAISE EXCEPTION 'submission not linked to vote' USING errcode = '55000';
  END IF;

  SELECT t.yes_weight_kobo, t.no_weight_kobo
  INTO v_yes, v_no
  FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

  IF v_yes >= v_no THEN
    RAISE EXCEPTION 'vote has not failed; contributor no votes are not a majority' USING errcode = '55000';
  END IF;

  PERFORM public._resolve_project_vote_proposal(p_proposal_id);

  PERFORM public.request_project_assignment_revision(v_submission_id, coalesce(v_note, ''));

  SELECT a.worker_id INTO v_worker_id
  FROM public.project_assignments a
  WHERE a.id = v_assignment_id;

  SELECT prof.display_name INTO v_worker_name
  FROM public.profiles prof
  WHERE prof.id = v_worker_id;

  v_worker_first := coalesce(public.display_first_name(v_worker_name), 'the worker');

  v_conversation_id := public.ensure_project_group_conversation(v_project_id);

  v_message_id := public.append_project_group_assignment_system_message(
    v_conversation_id,
    'assignment_submission_not_approved:' || p_proposal_id::text,
    format(
      'Contributor votes did not approve payment for %s''s submission. They can update their work and submit again.',
      v_worker_first
    ),
    v_user_id,
    jsonb_build_object(
      'proposal_id', p_proposal_id::text,
      'submission_id', v_submission_id::text,
      'assignment_id', v_assignment_id::text,
      'project_id', v_project_id::text,
      'worker_id', v_worker_id::text
    )
  );

  IF v_message_id IS NOT NULL THEN
    UPDATE public.project_group_conversations
    SET updated_at = now()
    WHERE id = v_conversation_id;
  END IF;

  SELECT p.display_name INTO v_creator_name
  FROM public.profiles p
  WHERE p.id = v_user_id;

  v_creator_first := coalesce(public.display_first_name(v_creator_name), 'The project creator');

  IF v_note IS NOT NULL THEN
    v_body := format(
      '%s closed the contributor vote without approving payment. They said: %s Open the project assignment to resubmit your work.',
      v_creator_first,
      v_note
    );
  ELSE
    v_body := format(
      '%s closed the contributor vote without approving payment. Open the project assignment to update and resubmit your work.',
      v_creator_first
    );
  END IF;

  PERFORM public.create_notification(
    v_worker_id,
    'project_assignment:' || v_assignment_id::text || ':submission_vote_rejected:' || p_proposal_id::text,
    'project_vote_failed'::public.notification_type,
    'Submission not approved for payment',
    v_body,
    format('/project/%s/assignment/%s', v_project_id, v_assignment_id),
    NULL,
    NULL,
    NULL,
    NULL,
    v_user_id,
    jsonb_strip_nulls(
      jsonb_build_object(
        'project_id', v_project_id,
        'assignment_id', v_assignment_id,
        'proposal_id', p_proposal_id,
        'submission_id', v_submission_id,
        'note', v_note
      )
    ),
    true
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.reject_submission_for_failing_open_release_vote(uuid, text) TO authenticated;