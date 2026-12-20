'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import Link from '@/components/AppLink';
import { ProfileCatalogueRail } from '@/components/profile/ProfileCatalogueRail';
import { ProfileTagInterestsLine } from '@/components/profile/ProfileTagInterestsLine';
import { ProfileHubActivityList } from '@/components/profile/ProfileHubActivityList';
import { ProfileStickyTabs, type ProfileHubTab } from '@/components/profile/ProfileStickyTabs';
import { IdentityVerifiedBadge } from '@/components/profile/IdentityVerifiedBadge';
import { AvatarWithViewer } from '@/components/profile/AvatarWithViewer';
import { LiveProfilePhotoCapture } from '@/components/profile/LiveProfilePhotoCapture';
import { ProfilePageHeaderActions } from '@/components/profile/ProfilePageHeaderActions';
import { useUserId } from '@/features/auth/use-user-id';
import { uploadLiveProfilePhoto } from '@/features/profile/capture-live-profile-photo';
import { consumeProfileEditLivePhotoIntent } from '@/features/profile/profile-edit-intent';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { ProfileHubSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState } from '@/components/ui/StateView';
import { hasProviderCommitments, useAttendance } from '@/features/attendance/api';
import { useMyIdentityStatus } from '@/features/identity/api';
import { useNotificationTagInterests } from '@/features/notifications/tag-interests';
import { useMyProfile } from '@/features/profile/api';
import { copyTextToClipboard, copyTextToClipboardSync } from '@/lib/copy-to-clipboard';
import { formatPhoneDisplay } from '@/lib/format';
import { toast } from 'sonner';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { useRouter } from '@/lib/navigation';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

function profileTabFromParam(value: string | null): ProfileHubTab {
  if (
    value === 'responses' ||
    value === 'projects' ||
    value === 'gists' ||
    value === 'requests'
  ) {
    return value;
  }
  return 'requests';
}

export function ProfilePage() {
  const router = useRouter();
  const colors = useColors();
  const userId = useUserId();
  const [searchParams, setSearchParams] = useSearchParams();
  const [captureOpen, setCaptureOpen] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);
  const phoneCopiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const profile = useMyProfile();
  const identityStatus = useMyIdentityStatus();
  const attendance = useAttendance();
  const tagInterests = useNotificationTagInterests();

  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<ProfileHubTab>(() => profileTabFromParam(tabParam));

  useEffect(() => {
    setActiveTab(profileTabFromParam(tabParam));
  }, [tabParam]);

  useEffect(() => {
    if (consumeProfileEditLivePhotoIntent()) setCaptureOpen(true);
  }, []);

  useEffect(
    () => () => {
      if (phoneCopiedTimeoutRef.current) clearTimeout(phoneCopiedTimeoutRef.current);
    },
    [],
  );

  const acknowledgePhoneCopied = useCallback(() => {
    setPhoneCopied(true);
    if (phoneCopiedTimeoutRef.current) clearTimeout(phoneCopiedTimeoutRef.current);
    phoneCopiedTimeoutRef.current = setTimeout(() => setPhoneCopied(false), 2000);
  }, []);

  const copyProfilePhone = useCallback(
    (phone: string) => {
      if (copyTextToClipboardSync(phone)) {
        acknowledgePhoneCopied();
        return;
      }
      void copyTextToClipboard(phone).then((copied) => {
        if (copied) acknowledgePhoneCopied();
      });
    },
    [acknowledgePhoneCopied],
  );

  const onSelectTab = useCallback(
    (tab: ProfileHubTab) => {
      setActiveTab(tab);
      setSearchParams({ tab }, { replace: true });
    },
    [setSearchParams],
  );

  const headerActions = <ProfilePageHeaderActions />;

  if (showQuerySkeleton(profile)) {
    return (
      <Screen className="bg-canvas">
        <Header title="Profile" onBack={() => router.back()} right={headerActions} />
        <ProfileHubSkeleton />
      </Screen>
    );
  }

  const data = profile.data;
  if (!data) {
    return (
      <Screen className="bg-canvas">
        <Header title="Profile" onBack={() => router.back()} right={headerActions} />
        <EmptyState
          icon="person-outline"
          title="Profile unavailable"
          message="Refresh when you are back online."
        />
      </Screen>
    );
  }

  const hasCommitments = hasProviderCommitments(attendance.data);

  const profileListHeader = (
    <div className="flex flex-col gap-4 pb-2">
      <div className="flex flex-col items-center gap-3 pt-1">
        <AvatarWithViewer
          path={data.avatar_path}
          name={data.display_name}
          size="lg"
          showActiveDot={hasCommitments}
        />

        <div className="flex w-full flex-col items-center gap-1.5">
          <div className="flex flex-row flex-wrap items-center justify-center gap-1.5">
            <p className="max-w-full text-center text-2xl font-bold text-ink">{data.display_name}</p>
            {identityStatus.data?.identityVerified ? <IdentityVerifiedBadge size={20} /> : null}
          </div>

          {data.username ? (
            <Link
              href={`/u/${data.username}`}
              className="text-base font-medium text-active active:opacity-80"
              aria-label={`Public profile at ${data.username}`}
            >
              @{data.username}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => router.push('/profile/edit')}
              className="text-base font-medium text-active active:opacity-80"
            >
              Claim a username
            </button>
          )}

          {data.bio ? (
            <p className="max-w-sm text-center text-base leading-6 text-muted">{data.bio}</p>
          ) : null}

          {data.phone ? (
            <button
              type="button"
              onClick={() => copyProfilePhone(data.phone!)}
              className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 active:opacity-80"
            >
              <IonIcon
                icon={phoneCopied ? ionIcons['checkmark-circle'] : ionIcons['copy-outline']}
                size={14}
                color={colors.active}
              />
              <span className="text-sm font-medium text-muted">{formatPhoneDisplay(data.phone)}</span>
            </button>
          ) : null}
        </div>
      </div>

      <ProfileTagInterestsLine tags={tagInterests.data ?? []} />
      <ProfileCatalogueRail />

      <ProfileStickyTabs active={activeTab} onChange={onSelectTab} />
    </div>
  );

  return (
    <>
      <Screen className="bg-canvas">
        <Header title="Profile" onBack={() => router.back()} right={headerActions} />
        <div className="min-h-0 flex-1">
          <ProfileHubActivityList activeTab={activeTab} listHeader={profileListHeader} />
        </div>
      </Screen>

      {captureOpen ? (
        <LiveProfilePhotoCapture
          onClose={() => setCaptureOpen(false)}
          onCaptured={(bytes) => {
            void (async () => {
              try {
                await uploadLiveProfilePhoto(userId, bytes);
                await profile.refetch();
                toast.success('Profile updated');
                setCaptureOpen(false);
              } catch (error) {
                toast.warning(
                  error instanceof Error ? error.message : 'Could not update profile photo.',
                );
              }
            })();
          }}
        />
      ) : null}
    </>
  );
}