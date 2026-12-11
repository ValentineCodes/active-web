'use client';

import { Navigate } from 'react-router-dom';

import { useSession } from '@/features/auth/use-session';
import { useHasSession } from '@/features/auth/use-user-id';
import { isHelperEngagementView } from '@/features/requests/activity-list';
import { useMyResponses } from '@/features/requests/responses-api';
import { useMyRequests } from '@/features/requests/requester-api';
import { useSearchParams } from '@/lib/navigation';
import { useRouteParam } from '@/lib/route-param';
import { RequestDetailSkeleton } from '@/components/ui/content-skeletons';
import { Screen } from '@/components/ui/Screen';
import { RequestDetailPage } from '@/views/RequestDetailPage';
import { RespondPage } from '@/views/RespondPage';

/** Owner detail vs helper browse — same URL as mobile (`/request/:id`). */
export function RequestRoutePage() {
  const id = useRouteParam('id');
  const search = useSearchParams();
  const fromFeedAsMine = search.get('mine') === '1';
  const { isAuthHydrated } = useSession();
  const hasSession = useHasSession();
  const myRequests = useMyRequests();
  const myResponses = useMyResponses();
  const isMineFromList = myRequests.data?.some((row) => row.request_id === id) ?? false;
  const isMine =
    hasSession && (isMineFromList || (fromFeedAsMine && !myRequests.isError));

  const helperEngagement = myResponses.data?.find(
    (row) =>
      row.request_id === id &&
      isHelperEngagementView({
        responseStatus: row.response_status,
        requestStatus: row.request_status,
      }),
  );

  if (!isAuthHydrated) {
    return (
      <Screen>
        <RequestDetailSkeleton />
      </Screen>
    );
  }

  if (!hasSession) {
    return <RespondPage />;
  }

  if (myRequests.isPending || myResponses.isPending) {
    return (
      <Screen>
        <RequestDetailSkeleton />
      </Screen>
    );
  }

  if (helperEngagement) {
    return <Navigate to={`/engagement/${id}`} replace />;
  }

  if (isMine) return <RequestDetailPage />;
  return <RespondPage />;
}
