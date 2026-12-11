'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { HomeFeedChromeProvider } from '@/components/home/HomeFeedChromeContext';
import { HomeActiveRequestFab } from '@/components/home/HomeActiveRequestFab';
import { HomeFeedFilterSheet } from '@/components/home/HomeFeedFilterSheet';
import { HomeFeedNearestLocationSheet } from '@/components/home/HomeFeedNearestLocationSheet';
import { HomeFeedHeader } from '@/components/home/HomeFeedHeader';
import { HomeFeed } from '@/components/marketplace/HomeFeed';
import { Screen } from '@/components/ui/Screen';
import { InlineError } from '@/components/ui/StateView';
import { useAttendance } from '@/features/attendance/api';
import {
  DEFAULT_HOME_FEED_FILTER,
  type HomeFeedFilterState,
} from '@/features/home/home-feed-filter';
import {
  readPersistedHomeFeedFilter,
  writePersistedHomeFeedFilter,
} from '@/features/home/home-feed-filter-storage';
import {
  homeGreetingToastMessage,
  markHomeGreetingToastShown,
  shouldShowHomeGreetingToast,
} from '@/features/home/home-greeting-toast';
import { showHomeActiveRequestBanner } from '@/features/home/home-guest';
import { pickHomeActiveRequest } from '@/features/requests/home-active-request';
import { useMyRequests } from '@/features/requests/requester-api';
import { useMyResponses } from '@/features/requests/responses-api';
import { useOptionalMyProfile } from '@/features/profile/api';
import { useHasSession } from '@/features/auth/use-user-id';
import { useMyWallet } from '@/features/wallet/api';
import {
  positionErrorMessage,
  readForegroundPermission,
  requestPosition,
  type Position,
} from '@/lib/geolocation';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

const NEAREST_SORT_SETTINGS_HINT =
  'Turn on location in your browser settings to sort the home feed by nearest.';

export function HomePage() {
  const hasSession = useHasSession();
  const profile = useOptionalMyProfile();
  const attendance = useAttendance();
  const requests = useMyRequests();
  const responses = useMyResponses();
  const wallet = useMyWallet();
  const [filterOpen, setFilterOpen] = useState(false);
  const [feedFilter, setFeedFilter] = useState<HomeFeedFilterState>(
    () => readPersistedHomeFeedFilter() ?? DEFAULT_HOME_FEED_FILTER,
  );
  const [pendingFeedFilter, setPendingFeedFilter] = useState<HomeFeedFilterState | null>(null);
  const [nearestLocationPromptOpen, setNearestLocationPromptOpen] = useState(false);
  const [nearestLocationLoading, setNearestLocationLoading] = useState(false);
  const [nearestLocationDeniedHint, setNearestLocationDeniedHint] = useState(false);
  const [feedLocationSeed, setFeedLocationSeed] = useState<Position | null>(null);

  const commitFeedFilter = useCallback((next: HomeFeedFilterState) => {
    writePersistedHomeFeedFilter(next);
    setFeedFilter(next);
    setFilterOpen(false);
    setPendingFeedFilter(null);
    setNearestLocationPromptOpen(false);
    setNearestLocationDeniedHint(false);
  }, []);

  const handleFeedFilterApply = useCallback(
    async (next: HomeFeedFilterState) => {
      if (next.sort !== 'nearest') {
        commitFeedFilter(next);
        return;
      }

      const permission = await readForegroundPermission();
      if (permission === 'granted') {
        commitFeedFilter(next);
        return;
      }

      setPendingFeedFilter(next);
      setNearestLocationDeniedHint(permission === 'denied');
      setNearestLocationPromptOpen(true);
    },
    [commitFeedFilter],
  );

  const handleNearestLocationAllow = useCallback(() => {
    setNearestLocationLoading(true);
    const pending = pendingFeedFilter;
    requestPosition().then((result) => {
      setNearestLocationLoading(false);
      if (result.ok) {
        if (pending) {
          setFeedLocationSeed(result.position);
          commitFeedFilter(pending);
        }
        return;
      }

      setNearestLocationDeniedHint(result.reason === 'permission-denied');
      toast.error(positionErrorMessage(result, NEAREST_SORT_SETTINGS_HINT));
    });
  }, [commitFeedFilter, pendingFeedFilter]);

  const handleNearestLocationPromptClose = useCallback(() => {
    if (nearestLocationLoading) return;
    setNearestLocationPromptOpen(false);
    setPendingFeedFilter(null);
    setNearestLocationDeniedHint(false);
  }, [nearestLocationLoading]);

  const activeRequest = pickHomeActiveRequest(requests.data, responses.data);
  const profileSkeleton = showQuerySkeleton(profile);
  const guest = !hasSession;

  useEffect(() => {
    if (hasSession && profile.isLoading && !profile.data) return;
    if (!shouldShowHomeGreetingToast()) return;
    const message = homeGreetingToastMessage(guest ? null : profile.data?.display_name);
    toast(message, {
      icon: (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center text-xl" aria-hidden>
          👋
        </span>
      ),
    });
    markHomeGreetingToastShown();
  }, [guest, hasSession, profile.isLoading, profile.data?.display_name]);

  if (hasSession && profile.isError) {
    return (
      <Screen className="px-5 pt-4">
        <InlineError error={profile.error} />
      </Screen>
    );
  }

  return (
    <Screen className="h-full min-h-0 overflow-hidden bg-canvas">
      <HomeFeedChromeProvider>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <HomeFeed searchQuery="" filter={feedFilter} locationSeed={feedLocationSeed} />
          <HomeFeedHeader
            guest={guest}
            loading={hasSession && profileSkeleton}
            displayName={profile.data?.display_name ?? null}
            avatarPath={profile.data?.avatar_path ?? null}
            attendance={attendance.data}
            walletAvailable={wallet.data?.available ?? null}
            walletCurrency={wallet.data?.currency ?? null}
            onFilterPress={() => setFilterOpen(true)}
          />
          {showHomeActiveRequestBanner(hasSession, activeRequest) && activeRequest ? (
            <HomeActiveRequestFab title={activeRequest.title} to={`/engagement/${activeRequest.id}`} />
          ) : null}
          <HomeFeedFilterSheet
            open={filterOpen}
            filter={feedFilter}
            onClose={() => setFilterOpen(false)}
            onApply={(next) => void handleFeedFilterApply(next)}
          />
          <HomeFeedNearestLocationSheet
            open={nearestLocationPromptOpen}
            onClose={handleNearestLocationPromptClose}
            onAllowLocation={handleNearestLocationAllow}
            loading={nearestLocationLoading}
            permissionDeniedHint={nearestLocationDeniedHint}
          />
        </div>
      </HomeFeedChromeProvider>
    </Screen>
  );
}