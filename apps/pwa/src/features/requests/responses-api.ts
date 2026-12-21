'use client';

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';

import {
  useBrowseRequest,
  useBrowseRequestAtReference,
  useBrowseRequestGuestDetail,
  useBrowseRequestPreview,
  type BrowseRequestDetail,
} from '@/features/requests/browse-api';
import { useHasSession, useUserId } from '@/features/auth/use-user-id';
import { useSession } from '@/features/auth/use-session';
import type { Position } from '@/lib/geolocation';
import { queryKeys } from '@/lib/query/keys';
import type { DeliveryDurationUnit } from '@/features/requests/delivery-duration';
import { supabase } from '@/lib/supabase/client';
import type { ReportServiceProblemInput } from '@/features/requests/requester-api';
import type { Database } from '@/lib/supabase/database.types';
import type { Nullable, RpcRow } from '@/lib/supabase/types';
import { normalizeRequestStatus } from '@/features/domain/transitions';
import { normalizeRequestTagSlugs } from '@/features/requests/tags';

/** Browse RPC `respond_allowed` is distance-based; enable when foreground location gates respond. */
const enforceRespondDistanceGate = false;

type Functions = Database['public']['Functions'];

type MyResponse = Nullable<
  RpcRow<Functions['my_responses']['Returns']>,
  | 'scheduled_for'
  | 'offered_amount'
  | 'quoted_amount'
  | 'requester_display_name'
  | 'requester_avatar_path'
  | 'requester_bio'
  | 'requester_rating_average'
  | 'requester_rating_count'
  | 'requester_completion_percent'
  | 'requester_identity_verified'
  | 'attachment_path'
  | 'video_path'
  | 'video_poster_path'
  | 'video_duration_ms'
  | 'decline_reason'
  | 'message'
  | 'posted_at'
  | 'proposed_delivery_at'
  | 'proposed_delivery_timezone'
  | 'proposed_delivery_duration_seconds'
  | 'proposed_delivery_duration_value'
  | 'proposed_delivery_duration_unit'
>;

export type RespondableRequest = {
  request_id: string;
  title: string;
  description: string;
  scheduled_for: string | null;
  offered_amount: number | null;
  currency: string;
  location_label: string;
  distance_m: number;
  requester_id: string;
  requester_display_name: string | null;
  requester_avatar_path: string | null;
  requester_bio: string | null;
  requester_rating_average: number | null;
  requester_rating_count: number | null;
  requester_completion_percent: number | null;
  requester_identity_verified: boolean | null;
  attachment_path: string | null;
  video_path: string | null;
  video_poster_path: string | null;
  video_duration_ms: number | null;
  tag_slugs: string[];
  posted_at: string;
  respond_allowed: boolean;
};

export function canRespondToRequest(request: RespondableRequest): boolean {
  return request.respond_allowed;
}

export function useResponderPreHandshakeConversation(requestId: string) {
  const enabled = useHasSession();
  return useQuery({
    queryKey: ['responder-pre-handshake-conversation', requestId],
    enabled: enabled && requestId.length > 0,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.rpc('get_responder_pre_handshake_conversation', {
        p_request_id: requestId,
      });
      if (error) throw error;
      return data ?? null;
    },
  });
}

function fromBrowseRequest(row: BrowseRequestDetail): RespondableRequest {
  return {
    request_id: row.request_id,
    title: row.title,
    description: row.description ?? '',
    scheduled_for: row.scheduled_for,
    offered_amount: row.offered_amount,
    currency: row.currency,
    location_label: row.location_label,
    distance_m: row.distance_m,
    requester_id: row.requester_id,
    requester_display_name: row.requester_display_name,
    requester_avatar_path: row.requester_avatar_path,
    requester_bio: row.requester_bio,
    requester_rating_average: row.requester_rating_average,
    requester_rating_count: row.requester_rating_count,
    requester_completion_percent: row.requester_completion_percent,
    requester_identity_verified: row.requester_identity_verified ?? false,
    attachment_path: row.attachment_path,
    video_path: row.video_path,
    video_poster_path: row.video_poster_path,
    video_duration_ms: row.video_duration_ms,
    tag_slugs: normalizeRequestTagSlugs(row.tag_slugs),
    posted_at: row.posted_at,
    respond_allowed: enforceRespondDistanceGate ? row.respond_allowed : true,
  };
}

function fromMyResponse(row: MyResponse): RespondableRequest {
  return {
    request_id: row.request_id,
    title: row.title,
    description: row.description ?? '',
    scheduled_for: row.scheduled_for,
    offered_amount: row.offered_amount,
    currency: row.currency,
    location_label: row.location_label,
    distance_m: row.distance_m,
    requester_id: row.requester_id,
    requester_display_name: row.requester_display_name,
    requester_avatar_path: row.requester_avatar_path,
    requester_bio: row.requester_bio,
    requester_rating_average: row.requester_rating_average,
    requester_rating_count: row.requester_rating_count,
    requester_completion_percent: row.requester_completion_percent,
    requester_identity_verified: row.requester_identity_verified ?? false,
    attachment_path: row.attachment_path,
    video_path: row.video_path,
    video_poster_path: row.video_poster_path,
    video_duration_ms: row.video_duration_ms,
    tag_slugs: [],
    posted_at: row.posted_at ?? row.created_at,
    respond_allowed:
      row.response_status === 'pending'
        ? true
        : row.response_status === 'declined'
          ? isOpenRequestStatus(row.request_status)
          : false,
  };
}

export type ExistingResponse = {
  responseId: string;
  createdAt: string | null;
  message: string | null;
  quotedAmount: number | null;
  proposedDeliveryDurationValue: number | null;
  proposedDeliveryDurationUnit: DeliveryDurationUnit | null;
  proposedDeliveryAt: string | null;
  proposedDeliveryTimezone: string | null;
};

function isOpenRequestStatus(status: string | null | undefined): boolean {
  const normalized = status ? normalizeRequestStatus(status as never) : null;
  return normalized === 'posted';
}

/** Opens a request for responding via browse + the caller's existing response row. */
export function useRequestForResponse(requestId: string, position: Position | null) {
  const { session, isAuthHydrated } = useSession();
  const isGuest = isAuthHydrated && !session;
  const mine = useMyResponses();
  const pendingRow = mine.data?.find(
    (row) => row.request_id === requestId && row.response_status === 'pending',
  );
  const declinedRow = mine.data?.find(
    (row) => row.request_id === requestId && row.response_status === 'declined',
  );
  const acceptedRow = mine.data?.find(
    (row) => row.request_id === requestId && row.response_status === 'accepted',
  );
  const participationRow = pendingRow ?? declinedRow ?? acceptedRow ?? null;
  const browseEnabled = (!session || mine.isSuccess) && !participationRow;
  const browse = useBrowseRequest(requestId, position, {
    enabled: browseEnabled && !isGuest && position !== null,
  });
  const browseAtReference = useBrowseRequestAtReference(requestId, {
    enabled: browseEnabled && !isGuest && position === null,
  });
  const preview = useBrowseRequestPreview(requestId);
  const guestDetail = useBrowseRequestGuestDetail(requestId, { enabled: isGuest && !participationRow });

  const previewRequest = preview.data ? fromBrowseRequest(preview.data) : null;

  const request: RespondableRequest | null = participationRow
    ? fromMyResponse(participationRow)
    : browse.data
      ? fromBrowseRequest(browse.data)
      : browseAtReference.data
        ? fromBrowseRequest(browseAtReference.data)
        : guestDetail.data
          ? fromBrowseRequest(guestDetail.data)
          : previewRequest;

  const existing: ExistingResponse | null = pendingRow
    ? {
        responseId: pendingRow.response_id,
        createdAt: pendingRow.created_at,
        message: pendingRow.message,
        quotedAmount: pendingRow.quoted_amount,
        proposedDeliveryDurationValue: pendingRow.proposed_delivery_duration_value ?? null,
        proposedDeliveryDurationUnit: pendingRow.proposed_delivery_duration_unit ?? null,
        proposedDeliveryAt: pendingRow.proposed_delivery_at ?? null,
        proposedDeliveryTimezone: pendingRow.proposed_delivery_timezone ?? null,
      }
    : null;

  const declinedParticipation =
    declinedRow && !pendingRow
      ? {
          declineReason: declinedRow.decline_reason,
          requestStillOpen: isOpenRequestStatus(declinedRow.request_status),
        }
      : null;

  return {
    request,
    existingResponse: existing,
    pendingResponseRow: pendingRow ?? null,
    declinedParticipation,
    needsLocation:
      enforceRespondDistanceGate && !isGuest && browseEnabled && position === null,
    isFetchingMatch: browse.isFetching,
    browseConfirmedClosed:
      !isGuest &&
      browseEnabled &&
      position !== null &&
      browse.isSuccess &&
      !browse.data &&
      !preview.data,
    isPending: !isAuthHydrated
      ? true
      : isGuest
        ? !request && guestDetail.isFetching
        : (mine.isPending && !mine.data && !preview.data) ||
          (browseEnabled &&
            !request &&
            ((position !== null && browse.isPending) ||
              (position === null && browseAtReference.isPending))),
    isError: isGuest ? guestDetail.isError : browse.isError || browseAtReference.isError || mine.isError,
    error: isGuest ? guestDetail.error : browse.error ?? browseAtReference.error ?? mine.error,
    refetch: async () => {
      if (isGuest) {
        await guestDetail.refetch();
        return;
      }
      await mine.refetch();
      if (browseEnabled && position !== null) {
        await browse.refetch();
      } else if (browseEnabled && position === null) {
        await browseAtReference.refetch();
      }
    },
  };
}

const liveResponseUpdates = {
  userId: null as string | null,
  subscribers: 0,
  channel: null as RealtimeChannel | null,
  queryClient: null as QueryClient | null,
};

function teardownLiveResponseChannel() {
  if (liveResponseUpdates.channel) {
    void supabase.removeChannel(liveResponseUpdates.channel);
    liveResponseUpdates.channel = null;
  }
  liveResponseUpdates.userId = null;
}

function invalidateLiveResponseQueries(
  queryClient: QueryClient,
  next: { status?: string; request_id?: string },
) {
  if (next.status !== 'accepted' && next.status !== 'pending') return;

  queryClient.invalidateQueries({ queryKey: queryKeys.attendance });
  queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
  queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll });
  queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll });
  queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll });
  if (next.request_id) {
    queryClient.invalidateQueries({ queryKey: queryKeys.engagement(next.request_id) });
    if (next.status === 'accepted') {
      queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(next.request_id) });
    }
  }
}

export function useLiveResponseUpdates() {
  const userId = useUserId();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    liveResponseUpdates.queryClient = queryClient;

    if (liveResponseUpdates.userId && liveResponseUpdates.userId !== userId) {
      teardownLiveResponseChannel();
      liveResponseUpdates.subscribers = 0;
    }

    liveResponseUpdates.subscribers += 1;

    if (!liveResponseUpdates.channel) {
      liveResponseUpdates.userId = userId;
      liveResponseUpdates.channel = supabase
        .channel(`responses:${userId}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'request_responses',
            filter: `responder_id=eq.${userId}`,
          },
          (payload) => {
            const client = liveResponseUpdates.queryClient;
            if (!client) return;
            invalidateLiveResponseQueries(
              client,
              payload.new as { status?: string; request_id?: string },
            );
          },
        )
        .subscribe();
    }

    return () => {
      liveResponseUpdates.subscribers -= 1;
      if (liveResponseUpdates.subscribers <= 0) {
        liveResponseUpdates.subscribers = 0;
        teardownLiveResponseChannel();
      }
    };
  }, [userId, queryClient]);
}

export function useMyResponses() {
  const enabled = useHasSession();
  return useQuery({
    queryKey: queryKeys.myResponses,
    enabled,
    queryFn: async (): Promise<MyResponse[]> => {
      const { data, error } = await supabase.rpc('my_responses');
      if (error) throw error;
      return data;
    },
  });
}

export function parseResponseOfferAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(/[^\d.]/g, ''));
  if (Number.isNaN(parsed) || parsed < 0) return null;
  return parsed;
}

/** Prefill for the response offer step (counter or requester's posted amount). */
export function responseWizardInitialOffer(
  quotedAmount: number | null | undefined,
  requesterOffer: number,
): string {
  const quoted = quotedAmount != null ? Number(quotedAmount) : null;
  const offered = Number(requesterOffer);
  const amount = quoted != null && Number.isFinite(quoted) && quoted > 0 ? quoted : offered;
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return String(Math.trunc(amount));
}

/** `null` means accept the requester's offer (no counter). */
export function counterOfferForRpc(
  requesterOffer: number,
  yourOfferRaw: string,
): number | null | 'invalid' {
  const parsed = parseResponseOfferAmount(yourOfferRaw);
  if (parsed === null) return 'invalid';
  const offered = Number(requesterOffer);
  if (parsed === offered) return null;
  return parsed;
}

export function useRespondToRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      requestId: string;
      message: string | null;
      quotedAmount: number | null;
      position: Position | null;
      proposedDeliveryDurationValue: number;
      proposedDeliveryDurationUnit: DeliveryDurationUnit;
    }) => {
      const deliveryArgs = {
        p_proposed_delivery_duration_value: input.proposedDeliveryDurationValue,
        p_proposed_delivery_duration_unit: input.proposedDeliveryDurationUnit,
      };

      if (!input.position) {
        const { error } = await supabase.rpc('respond_to_request', {
          p_request_id: input.requestId,
          p_message: input.message ?? undefined,
          p_quoted_amount: input.quotedAmount ?? undefined,
          ...deliveryArgs,
        });
        if (error) throw error;
        return;
      }

      const { error } = await supabase.rpc('respond_to_request', {
        p_request_id: input.requestId,
        p_message: input.message ?? undefined,
        p_quoted_amount: input.quotedAmount ?? undefined,
        p_latitude: input.position.latitude,
        p_longitude: input.position.longitude,
        ...deliveryArgs,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
    },
  });
}

export function useWithdrawResponse() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (responseId: string) => {
      const { error } = await supabase.rpc('withdraw_response', { p_response_id: responseId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
      queryClient.invalidateQueries({ queryKey: queryKeys.myRequests });
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll });
      queryClient.invalidateQueries({ queryKey: ['resolved-request-conversation'] });
      queryClient.invalidateQueries({ queryKey: ['conversation-participation-status'] });
    },
  });
}

export function useMarkServiceComplete(requestId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('mark_service_complete', { p_request_id: requestId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.engagement(requestId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
      queryClient.invalidateQueries({ queryKey: queryKeys.myRequests });
      queryClient.invalidateQueries({ queryKey: queryKeys.attendance });
    },
  });
}

export function useStartRequest(requestId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('start_request', { p_request_id: requestId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.engagement(requestId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
    },
  });
}

export function useReportClientNoShow(requestId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      input?: Pick<ReportServiceProblemInput, 'description' | 'evidencePaths'>,
    ) => {
      const { error } = await supabase.rpc('report_service_problem', {
        p_request_id: requestId,
        p_kind: 'client_no_show',
        p_description: input?.description ?? '',
        p_evidence_paths: input?.evidencePaths ?? [],
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.engagement(requestId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
      queryClient.invalidateQueries({ queryKey: queryKeys.myRequests });
    },
  });
}
