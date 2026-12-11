'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { HomeFeedProjectPage } from '@/components/home/HomeFeedProjectPage';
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
import {
  applyHomeFeedRowFilters,
  type HomeFeedFilterState,
} from '@/features/home/home-feed-filter';
import { useHomeBrowseFeed, type HomeBrowseFeedRow } from '@/features/requests/use-home-browse-feed';
import type { PublicRequest } from '@/features/requests/browse-api';
import { useHomeFeedChrome } from '@/components/home/HomeFeedChromeContext';
import { nextHomeHeaderCollapsed } from '@/features/home/home-feed-scroll-chrome';
import { useHomeFeedTabBarInset } from '@/components/ui/tab-bar-insets';
import { useElementScrollRestoration } from '@/lib/navigation/use-element-scroll-restoration';
import type { Position } from '@/lib/geolocation';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  searchQuery: string;
  filter: HomeFeedFilterState;
  locationSeed?: Position | null;
};

export function HomeFeed({ searchQuery, filter, locationSeed = null }: Props) {
  const feed = useHomeBrowseFeed(searchQuery, true, {
    sortMode: filter.sort,
    seedPosition: locationSeed,
  });
  const tabBarInset = useHomeFeedTabBarInset();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pageHeight, setPageHeight] = useState(0);
  const [profilePreview, setProfilePreview] = useState<PersonProfilePreview | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [hiddenAuthorIds, setHiddenAuthorIds] = useState<Set<string>>(() => new Set());
  const [activeIndex, setActiveIndex] = useState(0);
  const { setHeaderCollapsed } = useHomeFeedChrome();
  const lastScrollTopRef = useRef(0);

  const onBlockedAuthor = useCallback((authorUserId: string) => {
    setHiddenAuthorIds((previous) => {
      if (previous.has(authorUserId)) return previous;
      const next = new Set(previous);
      next.add(authorUserId);
      return next;
    });
  }, []);

  const visibleRows = applyHomeFeedRowFilters(
    feed.rows.filter((item) => {
      if (item.kind === 'request') return !hiddenAuthorIds.has(item.request.requester_id);
      return !hiddenAuthorIds.has(item.project.creator_id);
    }),
    filter,
  );

  const openRequesterProfile = useCallback((request: PublicRequest) => {
    setProfilePreview(personProfileFromPublicRequest(request));
    setProfileOpen(true);
  }, []);

  const openCreatorProfile = useCallback((project: PublicProject) => {
    setProfilePreview(personProfileFromPublicProject(project));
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

  const listReady = pageHeight > 0;
  const scrollReady = listReady && visibleRows.length > 0;
  const onPersistScroll = useElementScrollRestoration('screen:home-feed', scrollRef, scrollReady);

  const onScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      onPersistScroll(event);
      const scrollTop = event.currentTarget.scrollTop;
      setHeaderCollapsed((current) =>
        nextHomeHeaderCollapsed(scrollTop, lastScrollTopRef.current, current),
      );
      lastScrollTopRef.current = scrollTop;

      if (pageHeight < 1) return;
      const index = Math.round(scrollTop / pageHeight);
      setActiveIndex(index);
      if (!feed.hasNextPage || feed.isFetchingNextPage) return;
      if (index >= visibleRows.length - 2) feed.fetchNextPage();
    },
    [feed, onPersistScroll, pageHeight, setHeaderCollapsed, visibleRows.length],
  );

  return (
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      {feed.isError ? (
        <div className="px-5 pt-4">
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
      ) : feed.loading && feed.rows.length === 0 ? (
        listReady ? (
          <HomeFeedRequestPageSkeleton pageHeight={pageHeight} tabBarInset={tabBarInset} />
        ) : null
      ) : !feed.loading && visibleRows.length === 0 ? (
        <FeedEmptyBody className="min-h-0 flex-1" />
      ) : listReady ? (
        <div
          ref={scrollRef}
          className="h-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain bg-canvas [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={onScroll}
        >
          {visibleRows.map((item, index) => (
            <HomeFeedRowPage
              key={rowKey(item)}
              item={item}
              feed={feed}
              pageHeight={pageHeight}
              tabBarInset={tabBarInset}
              isActive={index === activeIndex}
              onRequesterPress={openRequesterProfile}
              onCreatorPress={openCreatorProfile}
              onBlockedAuthor={onBlockedAuthor}
            />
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

function rowKey(item: HomeBrowseFeedRow): string {
  return item.kind === 'request' ? item.request.request_id : item.project.project_id;
}

function HomeFeedRowPage({
  item,
  feed,
  pageHeight,
  tabBarInset,
  isActive,
  onRequesterPress,
  onCreatorPress,
  onBlockedAuthor,
}: {
  item: HomeBrowseFeedRow;
  feed: ReturnType<typeof useHomeBrowseFeed>;
  pageHeight: number;
  tabBarInset: number;
  isActive: boolean;
  onRequesterPress: (request: PublicRequest) => void;
  onCreatorPress: (project: PublicProject) => void;
  onBlockedAuthor: (authorUserId: string) => void;
}) {
  if (item.kind === 'project') {
    return (
      <HomeFeedProjectPage
        project={item.project}
        pageHeight={pageHeight}
        tabBarInset={tabBarInset}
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
      tabBarInset={tabBarInset}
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
