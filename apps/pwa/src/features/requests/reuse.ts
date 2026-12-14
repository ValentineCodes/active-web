import type { Database } from '@/lib/supabase/database.types';

type RequestStatus = Database['public']['Enums']['request_status'];

export type ReuseRequestSeed = {
  sourceRequestId: string;
  title: string;
  description: string | null;
  offeredAmount: number;
  latitude: number;
  longitude: number;
  locationLabel: string;
};

type ReuseSourceRow = {
  request_id: string;
  title: string;
  description: string | null;
  offered_amount: number | null;
  latitude: number;
  longitude: number;
  location_label: string;
  status: RequestStatus;
  expires_at: string | null;
};

/** Form prefill when reposting a completed or expired request (see `?from=` on `/request/new`). */
export function reuseRequestSeedFromRow(row: ReuseSourceRow): ReuseRequestSeed | null {
  if (!canReuseRequest(row.status, row.expires_at)) {
    return null;
  }

  if (row.offered_amount == null) {
    return null;
  }

  return {
    sourceRequestId: row.request_id,
    title: row.title,
    description: row.description,
    offeredAmount: row.offered_amount,
    latitude: row.latitude,
    longitude: row.longitude,
    locationLabel: row.location_label,
  };
}

export function isAwaitingReviewRequestView(
  status: RequestStatus,
  expiresAt: string | null,
): boolean {
  if (status === 'awaiting_review') {
    return true;
  }

  return status === 'posted' && expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();
}

export function canReuseRequest(status: RequestStatus, expiresAt: string | null): boolean {
  void expiresAt;
  return status === 'completed' || status === 'expired';
}

export function reuseRequestButtonLabel(status: RequestStatus): string | null {
  if (status === 'expired') {
    return 'Repost';
  }

  if (status === 'completed') {
    return 'Request again';
  }

  return null;
}

export function isExpiredRequestView(status: RequestStatus, expiresAt: string | null): boolean {
  void expiresAt;
  if (status === 'expired') {
    return true;
  }

  return false;
}

/** Searching rows past expiry use the same action as expired. */
export function reuseRequestButtonLabelForRequest(
  status: RequestStatus,
  expiresAt: string | null,
): string | null {
  if (isExpiredRequestView(status, expiresAt)) {
    return 'Repost';
  }

  return reuseRequestButtonLabel(status);
}
