'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { HomeFeedProjectPage } from '@/components/home/HomeFeedProjectPage';
import {
  HomeFeedGistPage,
} from '@/components/home/HomeFeedGistPage';
import { proximityLabelForGist } from '@/features/gist/gist-public';
import { HomeFeedRequestPage, HomeFeedRequestPageSkeleton } from '@/components/home/HomeFeedRequestPage';
import {
  PersonProfileSheet,
  personProfileFromPublicRequest,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { personProfileFromPublicProject } from '@/features/projects/project-creator-profile';
import type { PublicProject } from '@/features/projects/project-browse-api';
import { proximityLabelForRequest } from '@/features/requests/proximity-label';
import { IonIcon } from '@/components/ui/IonIcon';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { ionIcons } from '@/components/ui/ion-icons';
import type { HomeFeedFilterState } from '@/features/home/home-feed-filter';
import { useHomeBrowseFeed, type HomeBrowseFeedRow } from '@/features/requests/use-home-browse-feed';
import type { PublicRequest } from '@/features/requests/browse-api';
import type { PublicGist } from '@/features/gist/gist-public';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { readAppTabBarInset } from '@/components/ui/tab-bar-insets';
import { useElementScrollRestoration } from '@/lib/navigation/use-element-scroll-restoration';
import type { Position } from '@/lib/geolocation';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  searchQuery: string;
  filter: HomeFeedFilterState;
  locationSeed?: Position | null;
  /** Height of the header overlaying the top of the feed. */
  headerHeight: number;
};

const CARD_GAP_PX = 12;
/** How much of the next card shows above the tab bar: enough for its author row. */
const NEXT_CARD_PEEK_PX = 72;

export function HomeFeed({ searchQuery, filter, locationSeed = null, headerHeight }: Props) {
  const feed = useHomeBrowseFeed(searchQuery, true, {
    sortMode: filter.sort,
    seedPosition: locationSeed,
    filter,
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pageHeight, setPageHeight] = useState(0);
  const [profilePreview, setProfilePreview] = useState<PersonProfilePreview | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [hiddenAuthorIds, setHiddenAuthorIds] = useState<Set<string>>(() => new Set());
  const [activeIndex, setActiveIndex] = useState(0);

  const onBlockedAuthor = useCallback((authorUserId: string) => {
    setHiddenAuthorIds((previous) => {
      if (previous.has(authorUserId)) return previous;
      const next = new Set(previous);
      next.add(authorUserId);
      return next;
    });
  }, []);

  const visibleRows = feed.rows.filter((item) => {
    if (item.kind === 'request') return !hiddenAuthorIds.has(item.request.requester_id);
    if (item.kind === 'gist') return !hiddenAuthorIds.has(item.gist.author_id);
    return !hiddenAuthorIds.has(item.project.creator_id);
  });

  const openRequesterProfile = useCallback((request: PublicRequest) => {
    setProfilePreview(personProfileFromPublicRequest(request));
    setProfileOpen(true);
  }, []);

  const openCreatorProfile = useCallback((project: PublicProject) => {
    setProfilePreview(personProfileFromPublicProject(project));
    setProfileOpen(true);
  }, []);

  const openGistAuthorProfile = useCallback((gist: PublicGist) => {
    setProfilePreview(personProfileFromPublicGist(gist));
    setProfileOpen(true);
  }, []);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.round(el.clientHeight);
      if (next > 0) setPageHeight(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const tabBarInset = readAppTabBarInset();
  const cardHeight =
    pageHeight > 0
      ? Math.max(360, pageHeight - headerHeight - CARD_GAP_PX - tabBarInset - NEXT_CARD_PEEK_PX)
      : 0;
  const listReady = pageHeight > 0 && headerHeight > 0;
  const scrollReady = listReady && visibleRows.length > 0;
  const onPersistScroll = useElementScrollRestoration('screen:home-feed', scrollRef, scrollReady);

  useEffect(() => {
    if (!feed.filterTransitioning) return;
    setActiveIndex(0);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [feed.filterTransitioning]);

  const showFeedSkeleton =
    feed.filterTransitioning || (feed.loading && visibleRows.length === 0);

  const onScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      onPersistScroll(event);
      if (cardHeight < 1) return;
      const index = Math.round(event.currentTarget.scrollTop / (cardHeight + CARD_GAP_PX));
      setActiveIndex(index);
      if (!feed.hasNextPage || feed.isFetchingNextPage) return;
      if (index >= visibleRows.length - 2) feed.fetchNextPage();
    },
    [cardHeight, feed, onPersistScroll, visibleRows.length],
  );

  return (
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      {feed.isError ? (
        <div className="px-5" style={{ paddingTop: headerHeight + 16 }}>
          <InlineError error={feed.error} onRetry={() => void feed.refetch()} />
        </div>
      ) : null}

      {feed.searchNeedsLocation || feed.browseNeedsLocation ? (
        <div className="flex flex-1 flex-col justify-center px-5 pb-8">
          <EmptyState
            layout="list"
            icon="location-outline"
            title={feed.searchNeedsLocation ? 'Location needed to search' : 'Location needed for nearest'}
            message={
              feed.searchNeedsLocation
                ? 'Allow location to search open requests near you.'
                : 'Allow location to sort the home feed by nearest open requests.'
            }
            action={{ label: 'Enable location', onPress: () => void feed.sortByNearest() }}
          />
        </div>
      ) : showFeedSkeleton ? (
        listReady ? (
          <div
            className="flex flex-col gap-3"
            style={{ paddingTop: headerHeight, paddingBottom: tabBarInset + NEXT_CARD_PEEK_PX }}
          >
            <FeedCard>
              <HomeFeedRequestPageSkeleton pageHeight={cardHeight} />
            </FeedCard>
            <FeedCard>
              <HomeFeedRequestPageSkeleton pageHeight={cardHeight} />
            </FeedCard>
          </div>
        ) : null
      ) : !feed.loading && !feed.filterTransitioning && visibleRows.length === 0 ? (
        <FeedEmptyBody className="min-h-0 flex-1" />
      ) : listReady ? (
        <div
          ref={scrollRef}
          className="flex h-full snap-y snap-mandatory flex-col gap-3 overflow-y-auto overscroll-y-contain bg-canvas [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{
            paddingTop: headerHeight,
            scrollPaddingTop: headerHeight,
            paddingBottom: tabBarInset + NEXT_CARD_PEEK_PX,
          }}
          onScroll={onScroll}
        >
          {visibleRows.map((item, index) => (
            <FeedCard key={rowKey(item)}>
            <HomeFeedRowPage
              item={item}
              feed={feed}
              pageHeight={cardHeight}
              isActive={index === activeIndex}
              onRequesterPress={openRequesterProfile}
              onCreatorPress={openCreatorProfile}
              onGistAuthorPress={openGistAuthorProfile}
              onBlockedAuthor={onBlockedAuthor}
            />
            </FeedCard>
          ))}
        </div>
      ) : null}

      <PersonProfileSheet
        open={profileOpen}
        profile={profilePreview}
        onClose={() => setProfileOpen(false)}
      />
    </div>
  );
}

function FeedCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-4 shrink-0 snap-start snap-always overflow-hidden rounded-[28px] border border-hairline">
      {children}
    </div>
  );
}

function rowKey(item: HomeBrowseFeedRow): string {
  if (item.kind === 'request') return item.request.request_id;
  if (item.kind === 'gist') return item.gist.gist_id;
  return item.project.project_id;
}

function personProfileFromPublicGist(gist: PublicGist): PersonProfilePreview {
  return {
    userId: gist.author_id,
    displayName: gist.author_display_name,
    avatarPath: gist.author_avatar_path,
    ratingAverage: null,
    ratingCount: null,
  };
}

function HomeFeedRowPage({
  item,
  feed,
  pageHeight,
  isActive,
  onRequesterPress,
  onCreatorPress,
  onGistAuthorPress,
  onBlockedAuthor,
}: {
  item: HomeBrowseFeedRow;
  feed: ReturnType<typeof useHomeBrowseFeed>;
  pageHeight: number;
  isActive: boolean;
  onRequesterPress: (request: PublicRequest) => void;
  onCreatorPress: (project: PublicProject) => void;
  onGistAuthorPress: (gist: PublicGist) => void;
  onBlockedAuthor: (authorUserId: string) => void;
}) {
  const viewerUserId = useOptionalUserId();

  if (item.kind === 'gist') {
    const gist = item.gist;
    const isOwnGist = viewerUserId != null && gist.author_id === viewerUserId;
    return (
      <HomeFeedGistPage
        gist={gist}
        pageHeight={pageHeight}
        proximityLabel={proximityLabelForGist(gist, isOwnGist)}
        isOwnGist={isOwnGist}
        browsePosition={feed.position}
        onAuthorPress={() => onGistAuthorPress(gist)}
        onBlockedAuthor={onBlockedAuthor}
      />
    );
  }

  if (item.kind === 'project') {
    return (
      <HomeFeedProjectPage
        project={item.project}
        pageHeight={pageHeight}
        isActive={isActive}
        onCreatorPress={() => onCreatorPress(item.project)}
        onBlockedAuthor={onBlockedAuthor}
      />
    );
  }

  const request = item.request;
  const isOwnRequest = feed.ownOpenRequestIds.has(request.request_id);
  const waiting = Boolean(
    feed.myResponses?.some(
      (response) =>
        response.request_id === request.request_id &&
        response.response_status === 'pending' &&
        (response.request_status === 'posted' || response.request_status === 'searching'),
    ),
  );

  return (
    <HomeFeedRequestPage
      request={request}
      pageHeight={pageHeight}
      proximityLabel={proximityLabelForRequest(request, isOwnRequest)}
      isOwnRequest={isOwnRequest}
      waiting={waiting}
      browsePosition={feed.position}
      onRequesterPress={() => onRequesterPress(request)}
      isActive={isActive}
      onBlockedAuthor={onBlockedAuthor}
    />
  );
}

function FeedEmptyBody({ className }: { className?: string }) {
  const colors = useColors();
  return (
    <div
      className={`flex flex-col items-center justify-center px-5 pb-8 text-center ${className ?? ''}`}
    >
      <div className="flex w-full max-w-xs flex-col items-center gap-2">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
          <IonIcon icon={ionIcons['compass-outline']} size={24} color={colors.brand} />
        </div>
        <p className="text-base font-semibold text-ink">Nothing open right now</p>
        <p className="text-sm leading-5 text-muted">
          Open requests and live projects show up here. Check back soon.
        </p>
      </div>
    </div>
  );
}
