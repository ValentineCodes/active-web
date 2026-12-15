'use client';

import { useRouter } from '@/lib/navigation';
import { useQueryClient } from '@tanstack/react-query';

import { Avatar } from '@/components/ui/Avatar';
import { IonIcon } from '@/components/ui/IonIcon';
import { SkeletonBlock, SkeletonCircle, SkeletonLine } from '@/components/ui/Skeleton';
import { ionIcons } from '@/components/ui/ion-icons';
import { seedBrowseRequestFromFeed, type PublicRequest } from '@/features/requests/browse-api';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { requestOutcomeDescription } from '@/features/requests/outcome';
import type { Position } from '@/lib/geolocation';
import {
  formatAgo,
  formatMoney,
  formatDetailDeadlineRelative,
} from '@/lib/format';
import {
  HOME_FEED_CARD_DETAILS_OVERLAY_CLASS,
  HOME_FEED_CARD_TOUCH_BOTTOM_CLASS,
  HOME_FEED_POSTCARD_ACTION_PX,
  HOME_FEED_POSTCARD_MUTE_PX,
  useHomeFeedPostcardRowLayout,
} from '@/components/home/HomeFeedChromeContext';
import { HomeFeedVideoBackground } from '@/components/home/HomeFeedVideoBackground';
import { FeedPostOverflowPanel } from '@/components/social/FeedPostOverflowPanel';
import { useTheme } from '@/theme/ThemeProvider';
import { cn } from '@/lib/cn';

import {
  HOME_FEED_PHOTO_BOTTOM_SCRIM,
  HOME_FEED_PHOTO_TOP_SCRIM,
} from '@/components/home/home-feed-photo-scrim';
const LIGHT_GRID_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><circle cx="1" cy="1" r="0.75" fill="rgba(17,24,18,0.35)"/></svg>`,
  );
const DARK_GRID_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><circle cx="1" cy="1" r="0.75" fill="rgba(255,255,255,0.55)"/></svg>`,
  );
const DARK_SURFACE = '#111111';
const LIGHT_GLOW_GREEN = '#1FA35A';
const DARK_GLOW_GREEN = '#4ADE80';

type Props = {
  request: PublicRequest;
  pageHeight: number;
  proximityLabel: string;
  isOwnRequest: boolean;
  waiting: boolean;
  browsePosition: Position | null;
  onRequesterPress: () => void;
  isActive?: boolean;
  onBlockedAuthor?: (authorUserId: string) => void;
};

function requestHref(requestId: string, position: Position | null, isOwnRequest: boolean): string {
  const params = new URLSearchParams();
  if (position) {
    params.set('lat', String(position.latitude));
    params.set('lng', String(position.longitude));
  }
  if (isOwnRequest) params.set('mine', '1');
  const query = params.toString();
  return query ? `/request/${requestId}?${query}` : `/request/${requestId}`;
}

export function HomeFeedRequestPage({
  request,
  pageHeight,
  proximityLabel,
  isOwnRequest,
  waiting,
  browsePosition,
  onRequesterPress,
  isActive = false,
  onBlockedAuthor,
}: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { resolved, colors } = useTheme();
  const videoPath = request.video_path;
  const attachment = useRequestAttachmentUrl(request.attachment_path);
  const imageUri = attachment.data ?? null;
  const hasAttachmentPath = Boolean(request.attachment_path);
  const hasVideo = Boolean(videoPath);
  const hasPhoto = Boolean(imageUri);
  const photoLoading = hasAttachmentPath && !hasPhoto && attachment.isPending;
  const showAtmosphere = !hasVideo && !hasPhoto && !photoLoading;
  const darkAtmosphere = showAtmosphere && resolved === 'dark';
  const lightCopy = hasVideo || hasPhoto || darkAtmosphere;

  const title = request.title ?? 'Request';
  const description = requestOutcomeDescription(request.description);
  const postedLabel = request.posted_at ? formatAgo(request.posted_at) : null;

  const titleClass = lightCopy
    ? 'text-3xl font-bold leading-9 text-white'
    : 'text-3xl font-bold leading-9 text-ink';
  const bodyClass = lightCopy ? 'text-base leading-6 text-white/90' : 'text-base leading-6 text-muted';
  const requesterNameClass = lightCopy
    ? 'text-sm font-semibold leading-5 text-white'
    : 'text-sm font-semibold leading-5 text-ink';
  const metaSubClass = lightCopy ? 'text-xs font-normal leading-3 text-white/70' : 'text-xs font-normal leading-3 text-subtle';
  const whenChipClass = lightCopy ? 'rounded-full bg-white/15 px-3 py-1' : 'rounded-full bg-surface px-3 py-1';
  const whenTextClass = lightCopy ? 'text-sm font-semibold text-white' : 'text-sm font-semibold text-ink';
  const footerBorderClass = lightCopy ? 'border-t border-white/15' : 'border-t border-hairline';
  const whenIconColor = lightCopy ? '#ffffff' : colors.ink;
  const locationIconColor = whenIconColor;
  const locationTextClass = lightCopy ? 'text-sm font-medium text-white' : 'text-sm font-medium text-ink';

  const openDisabled = !isOwnRequest && waiting;
  const postcardRow = useHomeFeedPostcardRowLayout();
  const postcardRowOverflow = {
    actionTop: postcardRow.overflow.actionTop,
    actionRight: postcardRow.overflow.actionRight,
    transitionClass: postcardRow.transitionClass,
  };
  const postcardRowMute = {
    actionTop: postcardRow.mute.actionTop,
    actionRight: postcardRow.mute.actionRight,
    transitionClass: postcardRow.transitionClass,
  };

  const requesterProfileHeader = (
    <button
      type="button"
      aria-label={`View ${request.requester_display_name ?? 'requester'} profile`}
      onClick={(event) => {
        event.stopPropagation();
        onRequesterPress();
      }}
      className={cn(
        'absolute left-0 z-[3] flex flex-row items-center gap-2.5 text-left active:opacity-90',
        postcardRow.transitionClass,
      )}
      style={{
        top: postcardRow.profile.top,
        height: postcardRow.profile.height,
        paddingLeft: postcardRow.profile.paddingLeft,
        paddingRight: postcardRow.profile.paddingRight,
      }}
    >
      <Avatar size="sm" path={request.requester_avatar_path} name={request.requester_display_name} />
      <RequesterBlock
        requesterNameClass={requesterNameClass}
        name={request.requester_display_name ?? 'Someone nearby'}
        postedLabel={postedLabel}
        metaSubClass={metaSubClass}
      />
    </button>
  );

  const openRequest = () => {
    if (openDisabled) return;
    seedBrowseRequestFromFeed(queryClient, request, browsePosition);
    router.push(requestHref(request.request_id, browsePosition, isOwnRequest));
  };

  const cardDetails = (
    <RequestDetails
      request={request}
      title={title}
      description={description}
      proximityLabel={proximityLabel}
      isOwnRequest={isOwnRequest}
      waiting={waiting}
      titleClass={titleClass}
      bodyClass={bodyClass}
      whenChipClass={whenChipClass}
      whenTextClass={whenTextClass}
      whenIconColor={whenIconColor}
      footerBorderClass={footerBorderClass}
      locationIconColor={locationIconColor}
      locationTextClass={locationTextClass}
      chevronIconColor={lightCopy ? '#ffffff' : '#1FA35A'}
    />
  );

  if (showAtmosphere) {
    const surfaceTone = darkAtmosphere ? DARK_SURFACE : colors.canvas;

    return (
      <article
        style={{ height: pageHeight }}
        className="relative w-full shrink-0 snap-start snap-always overflow-hidden bg-canvas"
      >
        <div
          className="relative h-full min-h-0 overflow-hidden"
          style={{ backgroundColor: surfaceTone }}
        >
          <TextRequestGlow dark={darkAtmosphere} />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `url(${darkAtmosphere ? DARK_GRID_URI : LIGHT_GRID_URI})`,
              backgroundRepeat: 'repeat',
              opacity: darkAtmosphere ? 0.4 : 0.3,
            }}
            aria-hidden
          />

          <div
            className="pointer-events-none absolute left-5 z-[2] flex flex-row items-center gap-2"
            style={{ top: '32%' }}
          >
            <OpenRequestLabel dark={darkAtmosphere} />
          </div>

          <button
            type="button"
            aria-label={openDisabled ? 'Response pending' : `View request: ${title}`}
            disabled={openDisabled}
            onClick={openRequest}
            className={`absolute inset-x-0 top-0 z-[1] ${HOME_FEED_CARD_TOUCH_BOTTOM_CLASS} disabled:cursor-not-allowed active:opacity-95`}
          />

          {requesterProfileHeader}
          <FeedPostOverflowPanel
            entity="request"
            entityId={request.request_id}
            authorUserId={request.requester_id}
            authorDisplayName={request.requester_display_name}
            title={title}
            isOwn={isOwnRequest}
            onBlockedAuthor={onBlockedAuthor}
            lightIcon={lightCopy}
            postcardRowOverflow={postcardRowOverflow}
          />

          <div className={HOME_FEED_CARD_DETAILS_OVERLAY_CLASS}>
            {cardDetails}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      style={{ height: pageHeight }}
      className="relative w-full shrink-0 snap-start snap-always overflow-hidden bg-canvas"
    >
      <div className="relative h-full min-h-0 overflow-hidden bg-canvas">
        {hasVideo && videoPath ? (
          <HomeFeedVideoBackground
            videoPath={videoPath}
            posterPath={request.video_poster_path}
            durationMs={request.video_duration_ms}
            isActive={isActive}
            postcardRowMute={postcardRowMute}
          />
        ) : hasPhoto ? (
          <img src={imageUri!} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : photoLoading ? (
          <SkeletonBlock className="absolute inset-0 rounded-none" />
        ) : null}

        {hasVideo || hasPhoto ? (
          <>
            <div
              className="pointer-events-none absolute top-0 left-0 right-0 h-1/2"
              style={{ background: HOME_FEED_PHOTO_TOP_SCRIM }}
            />
            <div
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-1/2"
              style={{ background: HOME_FEED_PHOTO_BOTTOM_SCRIM }}
            />
          </>
        ) : null}

        <button
          type="button"
          aria-label={openDisabled ? 'Response pending' : `View request: ${title}`}
          disabled={openDisabled}
          onClick={openRequest}
          className={`absolute inset-x-0 top-0 z-[1] ${HOME_FEED_CARD_TOUCH_BOTTOM_CLASS} disabled:cursor-not-allowed active:opacity-95`}
        />

        {requesterProfileHeader}
        <FeedPostOverflowPanel
          entity="request"
          entityId={request.request_id}
          authorUserId={request.requester_id}
          authorDisplayName={request.requester_display_name}
          title={title}
          isOwn={isOwnRequest}
          onBlockedAuthor={onBlockedAuthor}
          lightIcon={lightCopy}
          postcardRowOverflow={postcardRowOverflow}
        />

        <div className={HOME_FEED_CARD_DETAILS_OVERLAY_CLASS}>
          {cardDetails}
        </div>
      </div>
    </article>
  );
}

function RequestDetails({
  request,
  title,
  description,
  proximityLabel,
  isOwnRequest,
  waiting,
  titleClass,
  bodyClass,
  whenChipClass,
  whenTextClass,
  whenIconColor,
  footerBorderClass,
  locationIconColor,
  locationTextClass,
  chevronIconColor,
}: {
  request: PublicRequest;
  title: string;
  description: string | null;
  proximityLabel: string;
  isOwnRequest: boolean;
  waiting: boolean;
  titleClass: string;
  bodyClass: string;
  whenChipClass: string;
  whenTextClass: string;
  whenIconColor: string;
  footerBorderClass: string;
  locationIconColor: string;
  locationTextClass: string;
  chevronIconColor: string;
}) {
  return (
  <>
    <div className="flex flex-row flex-wrap items-center gap-2">
      <span className="rounded-full bg-active px-3 py-1 text-sm font-bold text-on-brand">
        {formatMoney(request.offered_amount!, request.currency!)}
      </span>
      <span className={cn(whenChipClass, 'inline-flex items-center gap-1.5')}>
        <IonIcon icon={ionIcons['hourglass-outline']} size={14} color={whenIconColor} />
        <span className={whenTextClass}>{formatDetailDeadlineRelative(request.scheduled_for)}</span>
      </span>
    </div>

    <h2 className={`line-clamp-3 ${titleClass}`}>{title}</h2>
    {description ? <p className={`line-clamp-3 ${bodyClass}`}>{description}</p> : null}

    <div
      className={`mt-1 flex flex-row items-center justify-between gap-3 pt-3 ${footerBorderClass}`}
    >
      <span className="inline-flex items-center gap-1.5">
        <IonIcon icon={ionIcons['location-outline']} size={16} color={locationIconColor} />
        <span className={locationTextClass}>{proximityLabel}</span>
      </span>
      {waiting && !isOwnRequest ? (
        <span className="text-xs font-semibold text-active">Pending</span>
      ) : (
        <IonIcon icon={ionIcons['chevron-forward']} size={16} color={chevronIconColor} />
      )}
    </div>
  </>
  );
}

function glowColor(hex: string, alpha: number) {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

function TextRequestGlow({ dark }: { dark: boolean }) {
  const color = dark ? DARK_GLOW_GREEN : LIGHT_GLOW_GREEN;
  const peak = dark ? 0.16 : 0.2;
  return (
    <>
      {/* Match native end points ~(35%, 55%) — fade out early so glow stays top-right. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(
            218deg,
            ${glowColor(color, peak)} 0%,
            ${glowColor(color, peak * 0.3)} 22%,
            ${glowColor(color, 0)} 44%
          )`,
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(
            228deg,
            ${glowColor(color, peak * 0.65)} 0%,
            ${glowColor(color, 0)} 36%
          )`,
        }}
        aria-hidden
      />
    </>
  );
}

function OpenRequestLabel({ dark }: { dark: boolean }) {
  return (
    <div className="pointer-events-none flex flex-row items-center gap-2">
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: dark ? DARK_GLOW_GREEN : LIGHT_GLOW_GREEN }}
      />
      <span
        className="font-bold uppercase"
        style={{
          fontSize: 12,
          letterSpacing: 2,
          color: dark ? 'rgba(255,255,255,0.35)' : 'rgba(17,24,18,0.4)',
        }}
      >
        Open request
      </span>
    </div>
  );
}

function RequesterBlock({
  requesterNameClass,
  name,
  postedLabel,
  metaSubClass,
}: {
  requesterNameClass: string;
  name: string;
  postedLabel: string | null;
  metaSubClass: string;
}) {
  return (
    <div className="min-w-0 flex-1">
      <p className={`truncate ${requesterNameClass}`}>{name}</p>
      {postedLabel ? <p className={metaSubClass}>{postedLabel}</p> : null}
    </div>
  );
}

export function HomeFeedRequestPageSkeleton({ pageHeight }: { pageHeight: number }) {
  const postcardRow = useHomeFeedPostcardRowLayout();

  return (
    <div
      style={{ height: pageHeight }}
      className="relative w-full shrink-0 snap-start snap-always overflow-hidden bg-canvas"
      aria-hidden
    >
      <MotionFeedCardSkeletonBackground />
      <MotionFeedCardSkeletonRequesterRow postcardRow={postcardRow} />
      <MotionFeedCardSkeletonOverflowActions postcardRow={postcardRow} />
      <MotionFeedCardSkeletonOpenLabel />
      <MotionFeedCardSkeletonDetails />
    </div>
  );
}

function MotionFeedCardSkeletonBackground() {
  return <SkeletonBlock className="absolute inset-0 rounded-none" tone="default" motion="shimmer" />;
}

function MotionFeedCardSkeletonRequesterRow({
  postcardRow,
}: {
  postcardRow: ReturnType<typeof useHomeFeedPostcardRowLayout>;
}) {
  return (
    <div
      className="absolute left-0 z-[3] flex flex-row items-center gap-2.5"
      style={{
        top: postcardRow.profile.top,
        height: postcardRow.profile.height,
        paddingLeft: postcardRow.profile.paddingLeft,
        paddingRight: postcardRow.profile.paddingRight,
      }}
    >
      <SkeletonCircle className="h-10 w-10 shrink-0" tone="inset" motion="static" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <SkeletonLine className="w-32" tone="inset" motion="static" />
        <SkeletonLine className="h-3 w-20" tone="inset" motion="static" />
      </div>
    </div>
  );
}

function MotionFeedCardSkeletonOverflowActions({
  postcardRow,
}: {
  postcardRow: ReturnType<typeof useHomeFeedPostcardRowLayout>;
}) {
  return (
    <>
      <SkeletonBlock
        className="absolute z-[3] rounded-full"
        tone="inset"
        motion="static"
        style={{
          top: postcardRow.overflow.actionTop,
          right: postcardRow.overflow.actionRight,
          width: HOME_FEED_POSTCARD_ACTION_PX,
          height: HOME_FEED_POSTCARD_ACTION_PX,
        }}
      />
      <SkeletonBlock
        className="absolute z-[3] rounded-full"
        tone="inset"
        motion="static"
        style={{
          top: postcardRow.mute.actionTop,
          right: postcardRow.mute.actionRight,
          width: HOME_FEED_POSTCARD_MUTE_PX,
          height: HOME_FEED_POSTCARD_MUTE_PX,
        }}
      />
    </>
  );
}

function MotionFeedCardSkeletonOpenLabel() {
  return (
    <div className="pointer-events-none absolute left-5 z-[2] flex flex-row items-center gap-2" style={{ top: '32%' }}>
      <SkeletonCircle className="h-1.5 w-1.5" tone="inset" motion="static" />
      <SkeletonLine className="h-3 w-28" tone="inset" motion="static" />
    </div>
  );
}

function MotionFeedCardSkeletonDetails() {
  return (
    <div className={HOME_FEED_CARD_DETAILS_OVERLAY_CLASS}>
      <div className="flex flex-row flex-wrap items-center gap-2">
        <SkeletonBlock className="h-8 w-20 rounded-full" tone="inset" motion="static" />
        <SkeletonBlock className="h-8 w-24 rounded-full" tone="inset" motion="static" />
      </div>
      <SkeletonLine className="h-8 w-5/6" tone="inset" motion="static" />
      <SkeletonLine className="h-8 w-2/3" tone="inset" motion="static" />
      <SkeletonLine className="h-4 w-full" tone="inset" motion="static" />
      <MotionFeedCardSkeletonFooter />
    </div>
  );
}

function MotionFeedCardSkeletonFooter() {
  return (
    <div className="mt-1 flex flex-row items-center justify-between gap-3 pt-3">
      <SkeletonLine className="w-28" tone="inset" motion="static" />
      <SkeletonLine className="h-4 w-4" tone="inset" motion="static" />
    </div>
  );
}
