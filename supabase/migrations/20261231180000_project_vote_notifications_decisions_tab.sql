-- Contributor vote notifications: open project Decisions tab instead of legacy vote screen.

CREATE OR REPLACE FUNCTION public._notify_project_vote_opened(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal public.project_vote_proposals%rowtype;
  v_kind_label text;
  v_body text;
  rec record;
BEGIN
  SELECT * INTO v_proposal
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id;

  IF v_proposal.id IS NULL THEN
    RETURN;
  END IF;

  v_kind_label := CASE v_proposal.kind
    WHEN 'accept_worker_response'::public.project_vote_proposal_kind THEN 'Accept a worker response'
    WHEN 'release_payment'::public.project_vote_proposal_kind THEN 'Release payment for delivered work'
    ELSE 'Project decision'
  END;

  v_body := format(
    'Vote within 24 hours. No vote counts as approval. %s',
    v_kind_label
  );

  FOR rec IN
    SELECT s.contributor_id
    FROM public.project_vote_voter_snapshots s
    WHERE s.proposal_id = p_proposal_id
      AND s.contributor_id <> v_proposal.initiated_by
  LOOP
    PERFORM public.create_notification(
      rec.contributor_id,
      'project_vote:' || p_proposal_id::text || ':' || rec.contributor_id::text,
      'project_vote_requested'::public.notification_type,
      'Contributor vote needed',
      v_body,
      format('/project/%s?tab=decisions', v_proposal.project_id),
      NULL,
      NULL,
      NULL,
      NULL,
      v_proposal.initiated_by,
      jsonb_build_object(
        'project_id', v_proposal.project_id,
        'proposal_id', p_proposal_id,
        'kind', v_proposal.kind
      ),
      true
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._resolve_project_vote_proposal(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal public.project_vote_proposals%rowtype;
  v_yes bigint;
  v_no bigint;
  v_passed boolean;
  rec record;
BEGIN
  SELECT * INTO v_proposal
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id
  FOR UPDATE;

  IF v_proposal.id IS NULL OR v_proposal.status <> 'open'::public.project_vote_proposal_status THEN
    RETURN;
  END IF;

  SELECT t.yes_weight_kobo, t.no_weight_kobo
  INTO v_yes, v_no
  FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

  v_passed := v_yes >= v_no;

  UPDATE public.project_vote_proposals
  SET status = CASE
        WHEN v_passed THEN 'passed'::public.project_vote_proposal_status
        ELSE 'failed'::public.project_vote_proposal_status
      END,
      resolved_at = now(),
      yes_weight_kobo = v_yes,
      no_weight_kobo = v_no
  WHERE id = p_proposal_id;

  IF v_passed THEN
    PERFORM set_config('active.vote_actor', v_proposal.initiated_by::text, true);
    PERFORM set_config('active.vote_finalize', p_proposal_id::text, true);

    IF v_proposal.kind = 'accept_worker_response'::public.project_vote_proposal_kind THEN
      PERFORM public._finalize_accept_project_worker_response(v_proposal.assignment_id, v_proposal.initiated_by);
    ELSE
      PERFORM public.approve_and_payout_project_assignment(
        v_proposal.assignment_id,
        v_proposal.milestone_id,
        v_proposal.payout_idempotency_key
      );
    END IF;
  END IF;

  PERFORM set_config('active.vote_finalize', '', true);
  PERFORM set_config('active.vote_actor', '', true);

  FOR rec IN
    SELECT s.contributor_id
    FROM public.project_vote_voter_snapshots s
    WHERE s.proposal_id = p_proposal_id
  LOOP
    PERFORM public.create_notification(
      rec.contributor_id,
      'project_vote_outcome:' || p_proposal_id::text || ':' || rec.contributor_id::text,
      CASE
        WHEN v_passed THEN 'project_vote_passed'::public.notification_type
        ELSE 'project_vote_failed'::public.notification_type
      END,
      CASE WHEN v_passed THEN 'Contributor vote passed' ELSE 'Contributor vote did not pass' END,
      CASE
        WHEN v_passed THEN 'The requested project action will proceed.'
        ELSE 'The requested project action was not approved.'
      END,
      format('/project/%s?tab=decisions', v_proposal.project_id),
      NULL,
      NULL,
      NULL,
      NULL,
      v_proposal.initiated_by,
      jsonb_build_object(
        'project_id', v_proposal.project_id,
        'proposal_id', p_proposal_id,
        'passed', v_passed
      ),
      true
    );
  END LOOP;
END;
$$;