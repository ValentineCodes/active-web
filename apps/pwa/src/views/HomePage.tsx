'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { HomeActiveRequestFab } from '@/components/home/HomeActiveRequestFab';
import { HomeFeedHeader } from '@/components/home/HomeFeedHeader';
import { HomeFeed } from '@/components/marketplace/HomeFeed';
import { Screen } from '@/components/ui/Screen';
import { InlineError } from '@/components/ui/StateView';
import { DEFAULT_HOME_FEED_FILTER } from '@/features/home/home-feed-filter';
import {
  homeGreetingToastMessage,
  markHomeGreetingToastShown,
  shouldShowHomeGreetingToast,
} from '@/features/home/home-greeting-toast';
import { showHomeActiveRequestBanner } from '@/features/home/home-guest';
import { pickHomeActiveRequest } from '@/features/requests/home-active-request';
import { useMyActiveProjectWork } from '@/features/projects/project-api';
import { useMyRequests } from '@/features/requests/requester-api';
import { useMyResponses } from '@/features/requests/responses-api';
import { useOptionalMyProfile } from '@/features/profile/api';
import { useHasSession } from '@/features/auth/use-user-id';
import { useMyWallet } from '@/features/wallet/api';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

export function HomePage() {
  const hasSession = useHasSession();
  const profile = useOptionalMyProfile();
  const requests = useMyRequests();
  const responses = useMyResponses();
  const wallet = useMyWallet();
  const [headerHeight, setHeaderHeight] = useState(0);

  const projectWork = useMyActiveProjectWork();
  const activeRequest = pickHomeActiveRequest(requests.data, responses.data, projectWork.data);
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
      <div className="relative flex min-h-0 flex-1 flex-col">
        <HomeFeed searchQuery="" filter={DEFAULT_HOME_FEED_FILTER} headerHeight={headerHeight} />
        <HomeFeedHeader
          guest={guest}
          loading={hasSession && profileSkeleton}
          displayName={profile.data?.display_name ?? null}
          avatarPath={profile.data?.avatar_path ?? null}
          walletAvailable={wallet.data?.available ?? null}
          walletCurrency={wallet.data?.currency ?? null}
          onHeightChange={setHeaderHeight}
        />
        {showHomeActiveRequestBanner(hasSession, activeRequest) && activeRequest ? (
          <HomeActiveRequestFab title={activeRequest.title} to={activeRequest.href} />
        ) : null}
      </div>
    </Screen>
  );
}