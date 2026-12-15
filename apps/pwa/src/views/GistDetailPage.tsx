'use client';

import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { GistDetailSocialBar } from '@/components/gist/GistDetailSocialBar';
import { GistDocumentView } from '@/features/gist/GistDocumentView';
import { proximityLabelForGist } from '@/features/gist/gist-public';
import { useBrowseGist, useBrowseGistAtReference } from '@/features/gist/gist-browse-api';
import {
  GistDetailBodySkeleton,
  GistDetailPageSkeleton,
} from '@/components/gist/GistDetailPageSkeleton';
import { isGistDetailBodyLoadingPlaceholder } from '@/features/gist/gist-detail';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import type { GistDetail } from '@/features/gist/gist-detail';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { Avatar } from '@/components/ui/Avatar';
import { Screen } from '@/components/ui/Screen';
import { InlineError } from '@/components/ui/StateView';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { useGistViewerReaction } from '@/features/gist/use-gist-viewer-reaction';
import type { GistViewerReaction } from '@/features/gist/gist-viewer-reaction';
import {
  usePostOverflowActions,
  type PostOverflowInput,
} from '@/features/social/use-post-overflow-actions';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { MARKET } from '@/config';
import { formatAgo, formatCoarseLocationLabel } from '@/lib/format';
import { parsePositionParam } from '@/lib/geolocation';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRouteParam } from '@/lib/route-param';
import type { Position } from '@/lib/geolocation';
import { useColors } from '@/theme/ThemeProvider';

function GistDetailBody({
  gist,
  locationLabel,
  postedLabel,
  bodyLoading,
  reactionCountsReady,
  browsePosition,
  onAuthorPress,
  onShare,
}: {
  gist: GistDetail;
  locationLabel: string;
  postedLabel: string | null;
  bodyLoading: boolean;
  reactionCountsReady: boolean;
  browsePosition: Position | null;
  onAuthorPress: () => void;
  onShare: () => void;
}) {
  const colors = useColors();
  const viewerUserId = useOptionalUserId();
  const { reaction, counts, toggleReaction } = useGistViewerReaction(
    gist.gist_id,
    {
      counts: {
        like_count: gist.like_count ?? 0,
        dislike_count: gist.dislike_count ?? 0,
      },
      viewerReaction: gist.viewer_reaction,
    },
    {
      persistToServer: Boolean(viewerUserId),
      detailReady: !bodyLoading && reactionCountsReady,
      browsePosition,
    },
  );

  const onReaction = useCallback(
    (pressed: GistViewerReaction) => {
      if (!viewerUserId) {
        toast.message('Sign in to react to gists.');
        return;
      }
      toggleReaction(pressed);
    },
    [toggleReaction, viewerUserId],
  );

  const onComment = useCallback(() => {
    toast.message('Comments are coming soon.');
  }, []);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-28">
        <header className="px-5 pb-4 pt-0">
          <div className="inline-flex items-center gap-1.5 text-sm text-muted">
            <IonIcon icon={ionIcons['location-outline']} size={16} color={colors.subtle} />
            <span>{locationLabel}</span>
          </div>

          <h1 className="mt-3 text-2xl font-bold leading-tight text-ink">{gist.title}</h1>

          <button
            type="button"
            className="mt-4 flex w-full flex-row items-center gap-2.5 text-left active:opacity-90"
            onClick={onAuthorPress}
          >
            <Avatar size="xs" path={gist.author_avatar_path} name={gist.author_display_name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                {gist.author_display_name ?? 'Someone nearby'}
              </p>
              {postedLabel ? <p className="text-xs text-subtle">{postedLabel}</p> : null}
            </div>
          </button>
        </header>

        {bodyLoading ? (
          <GistDetailBodySkeleton
            showMediaPlaceholder={Boolean(gist.attachment_path || gist.video_path)}
          />
        ) : (
          <GistDocumentView
            title={gist.title}
            body={gist.body}
            showTitle={false}
            className="px-5 pb-4"
          />
        )}
      </div>

      <GistDetailSocialBar
        reaction={reaction}
        likeCount={counts.like_count}
        dislikeCount={counts.dislike_count}
        onReaction={onReaction}
        onComment={onComment}
        onShare={onShare}
      />
    </>
  );
}

function GistDetailLoaded({
  gist,
  isOwnGist,
  locationLabel,
  postedLabel,
  bodyLoading,
  reactionCountsReady,
  browsePosition,
  onAuthorPress,
}: {
  gist: GistDetail;
  isOwnGist: boolean;
  locationLabel: string;
  postedLabel: string | null;
  bodyLoading: boolean;
  reactionCountsReady: boolean;
  browsePosition: Position | null;
  onAuthorPress: () => void;
}) {
  const router = useRouter();
  const overflowInput: PostOverflowInput = {
    entity: 'gist',
    entityId: gist.gist_id,
    authorUserId: gist.author_id,
    authorDisplayName: gist.author_display_name,
    title: gist.title,
    isOwn: isOwnGist,
    includeShare: false,
  };
  const postOverflow = usePostOverflowActions(overflowInput);
  const headerMenuActions =
    !isOwnGist && postOverflow.menuActions.length > 0 ? postOverflow.menuActions : undefined;

  return (
    <>
      <RequestFlowHeader
        title="Gist"
        onBack={() => router.back()}
        menuActions={headerMenuActions}
      />
      {!isOwnGist ? (
        <PostOverflowModals
          reportOpen={postOverflow.reportOpen}
          onReportClose={() => postOverflow.setReportOpen(false)}
          onReportSubmit={({ issueId, comment }) =>
            postOverflow.submitReport(issueId, comment)
          }
          reportIssues={MARKETPLACE_CONTENT_REPORT_ISSUES}
          blockOpen={postOverflow.blockOpen}
          onBlockClose={() => postOverflow.setBlockOpen(false)}
          onBlockConfirm={() => postOverflow.confirmBlock()}
          blockTargetLabel={postOverflow.blockTargetLabel}
          blockPending={postOverflow.blockPending}
        />
      ) : null}
      <GistDetailBody
        gist={gist}
        locationLabel={locationLabel}
        postedLabel={postedLabel}
        bodyLoading={bodyLoading}
        reactionCountsReady={reactionCountsReady}
        browsePosition={browsePosition}
        onAuthorPress={onAuthorPress}
        onShare={() => postOverflow.share()}
      />
    </>
  );
}

function personFromGist(gist: {
  author_id: string;
  author_display_name: string | null;
  author_avatar_path: string | null;
}): PersonProfilePreview {
  return {
    userId: gist.author_id,
    displayName: gist.author_display_name,
    avatarPath: gist.author_avatar_path,
    ratingAverage: null,
    ratingCount: null,
  };
}

export function GistDetailPage() {
  const router = useRouter();
  const gistId = useRouteParam('id');
  const search = useSearchParams();
  const viewerUserId = useOptionalUserId();
  const [profilePreview, setProfilePreview] = useState<PersonProfilePreview | null>(null);

  const seedPosition = useMemo(
    () => parsePositionParam(search.get('lat') ?? undefined, search.get('lng') ?? undefined),
    [search],
  );

  const browsePosition = seedPosition;
  const positioned = useBrowseGist(gistId, browsePosition, { enabled: browsePosition !== null });
  const reference = useBrowseGistAtReference(gistId, { enabled: browsePosition === null });

  const gistQuery = browsePosition !== null ? positioned : reference;
  const gist = gistQuery.data;
  const showFullSkeleton = showQuerySkeleton(gistQuery);
  const bodyLoading = Boolean(gist && isGistDetailBodyLoadingPlaceholder(gist.body));
  const reactionCountsReady = gist?.reactionCountsReady !== false;
  const isOwnGist = viewerUserId != null && gist?.author_id === viewerUserId;
  const postedLabel = gist?.posted_at ? formatAgo(gist.posted_at) : null;
  const locationLabel =
    gist && isOwnGist
      ? proximityLabelForGist(gist, true)
      : gist?.location_label
        ? formatCoarseLocationLabel(gist.location_label)
        : 'Nearby';

  return (
    <Screen className="flex min-h-[100dvh] flex-col bg-canvas">
      {showFullSkeleton || gistQuery.isError || !gist ? (
        <RequestFlowHeader title="Gist" onBack={() => router.back()} />
      ) : null}
      {showFullSkeleton ? (
        <GistDetailPageSkeleton />
      ) : gistQuery.isError ? (
        <InlineError
          message={
            gistQuery.error instanceof Error ? gistQuery.error.message : 'Could not load this gist.'
          }
          onRetry={() => void gistQuery.refetch()}
        />
      ) : !gist ? (
        <InlineError message="This gist is not available." onRetry={() => void gistQuery.refetch()} />
      ) : (
        <GistDetailLoaded
          gist={gist}
          isOwnGist={isOwnGist}
          locationLabel={locationLabel}
          postedLabel={postedLabel}
          bodyLoading={bodyLoading}
          reactionCountsReady={reactionCountsReady}
          browsePosition={browsePosition}
          onAuthorPress={() => setProfilePreview(personFromGist(gist))}
        />
      )}

      <PersonProfileSheet
        open={profilePreview !== null}
        profile={profilePreview}
        onClose={() => setProfilePreview(null)}
      />
    </Screen>
  );
}

export function gistDetailHref(gistId: string, position: Position | null): string {
  const params = new URLSearchParams();
  if (position) {
    params.set('lat', String(position.latitude));
    params.set('lng', String(position.longitude));
  } else {
    params.set('lat', String(MARKET.guestBrowseReference.latitude));
    params.set('lng', String(MARKET.guestBrowseReference.longitude));
  }
  const query = params.toString();
  return query ? `/gist/${gistId}?${query}` : `/gist/${gistId}`;
}