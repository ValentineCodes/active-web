'use client';

import { Avatar } from '@/components/ui/Avatar';
import { IonIcon } from '@/components/ui/IonIcon';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { GistFeelBadge } from '@/components/home/GistFeelBadge';
import {
  HOME_FEED_CARD_DETAILS_OVERLAY_CLASS,
  HOME_FEED_CARD_TOUCH_BOTTOM_CLASS,
  useHomeFeedPostcardRowLayout,
} from '@/components/home/HomeFeedChromeContext';
import { FeedPostOverflowPanel } from '@/components/social/FeedPostOverflowPanel';
import type { PublicGist } from '@/features/gist/gist-public';
import { seedBrowseGistFromFeed } from '@/features/gist/gist-browse-api';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { gistDetailHref } from '@/views/GistDetailPage';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { formatAgo } from '@/lib/format';
import { useRouter } from '@/lib/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ionIcons } from '@/components/ui/ion-icons';
import { useTheme } from '@/theme/ThemeProvider';
import { cn } from '@/lib/cn';
import type { Position } from '@/lib/geolocation';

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
  gist: PublicGist;
  pageHeight: number;
  proximityLabel: string;
  isOwnGist: boolean;
  browsePosition: Position | null;
  onAuthorPress: () => void;
  onBlockedAuthor?: (authorUserId: string) => void;
};

export function HomeFeedGistPage({
  gist,
  pageHeight,
  proximityLabel,
  isOwnGist,
  browsePosition,
  onAuthorPress,
  onBlockedAuthor,
}: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const viewerUserId = useOptionalUserId() ?? null;
  const { resolved, colors } = useTheme();
  const attachment = useRequestAttachmentUrl(gist.attachment_path);
  const imageUri = attachment.data ?? null;
  const hasPhoto = Boolean(imageUri);
  const photoLoading = Boolean(gist.attachment_path) && !hasPhoto && attachment.isPending;
  const showAtmosphere = !hasPhoto && !photoLoading;
  const darkAtmosphere = showAtmosphere && resolved === 'dark';
  const lightCopy = hasPhoto || darkAtmosphere;

  const title = gist.title;
  const summary = gist.summary || null;
  const postedLabel = gist.posted_at ? formatAgo(gist.posted_at) : null;

  const titleClass = lightCopy
    ? 'text-2xl font-bold leading-8 text-white'
    : 'text-2xl font-bold leading-8 text-ink';
  const bodyClass = lightCopy ? 'text-base leading-6 text-white/90' : 'text-base leading-6 text-muted';
  const authorNameClass = lightCopy
    ? 'text-sm font-semibold leading-5 text-white'
    : 'text-sm font-semibold leading-5 text-ink';
  const metaSubClass = lightCopy
    ? 'text-xs font-normal leading-3 text-white/70'
    : 'text-xs font-normal leading-3 text-subtle';
  const footerBorderClass = lightCopy ? 'border-t border-white/15' : 'border-t border-hairline';
  const locationIconColor = lightCopy ? '#ffffff' : colors.ink;
  const locationTextClass = lightCopy ? 'text-sm font-medium text-white' : 'text-sm font-medium text-ink';
  const chevronIconColor = lightCopy ? '#ffffff' : '#1FA35A';

  const openGist = () => {
    seedBrowseGistFromFeed(queryClient, gist, browsePosition, viewerUserId);
    router.push(gistDetailHref(gist.gist_id, browsePosition), { state: { gistFeedPreview: gist } });
  };

  const postcardRow = useHomeFeedPostcardRowLayout();
  const postcardRowOverflow = {
    actionTop: postcardRow.overflow.actionTop,
    actionRight: postcardRow.overflow.actionRight,
    transitionClass: postcardRow.transitionClass,
  };

  const authorHeader = (
    <button
      type="button"
      aria-label={`View ${gist.author_display_name ?? 'author'} profile`}
      onClick={(event) => {
        event.stopPropagation();
        onAuthorPress();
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
      <Avatar size="xs" path={gist.author_avatar_path} name={gist.author_display_name} />
      <div className="min-w-0 flex-1">
        <p className={`truncate ${authorNameClass}`}>{gist.author_display_name ?? 'Someone nearby'}</p>
        {postedLabel ? <p className={metaSubClass}>{postedLabel}</p> : null}
      </div>
    </button>
  );

  const overflowPanel = (
    <FeedPostOverflowPanel
      entity="gist"
      entityId={gist.gist_id}
      authorUserId={gist.author_id}
      authorDisplayName={gist.author_display_name}
      title={title}
      isOwn={isOwnGist}
      onBlockedAuthor={onBlockedAuthor}
      lightIcon={lightCopy}
      postcardRowOverflow={postcardRowOverflow}
    />
  );

  const cardDetails = (
    <GistDetails
      gist={gist}
      title={title}
      summary={summary}
      proximityLabel={proximityLabel}
      titleClass={titleClass}
      bodyClass={bodyClass}
      footerBorderClass={footerBorderClass}
      locationIconColor={locationIconColor}
      locationTextClass={locationTextClass}
      chevronIconColor={chevronIconColor}
      onMedia={lightCopy}
    />
  );

  if (showAtmosphere) {
    const surfaceTone = darkAtmosphere ? DARK_SURFACE : colors.canvas;
    return (
      <article
        style={{ height: pageHeight }}
        className="relative w-full shrink-0 snap-start snap-always overflow-hidden bg-canvas"
      >
        <div className="relative h-full min-h-0 overflow-hidden" style={{ backgroundColor: surfaceTone }}>
          <TextGistGlow dark={darkAtmosphere} />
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
            <GistsAtmosphereLabel dark={darkAtmosphere} />
          </div>
          <button
            type="button"
            aria-label={`Open gist: ${title}`}
            onClick={openGist}
            className={`absolute inset-x-0 top-0 z-[1] ${HOME_FEED_CARD_TOUCH_BOTTOM_CLASS} active:opacity-95`}
          />
          {authorHeader}
          {overflowPanel}
          <div className={HOME_FEED_CARD_DETAILS_OVERLAY_CLASS}>{cardDetails}</div>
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
        {hasPhoto ? (
          <img src={imageUri!} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : photoLoading ? (
          <SkeletonBlock className="absolute inset-0 rounded-none" />
        ) : null}

        {hasPhoto ? (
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
          aria-label={`Open gist: ${title}`}
          onClick={openGist}
          className={`absolute inset-x-0 top-0 z-[1] ${HOME_FEED_CARD_TOUCH_BOTTOM_CLASS} active:opacity-95`}
        />

        {authorHeader}
        {overflowPanel}
        <div className={HOME_FEED_CARD_DETAILS_OVERLAY_CLASS}>{cardDetails}</div>
      </div>
    </article>
  );
}

function GistDetails({
  gist,
  title,
  summary,
  proximityLabel,
  titleClass,
  bodyClass,
  footerBorderClass,
  locationIconColor,
  locationTextClass,
  chevronIconColor,
  onMedia,
}: {
  gist: PublicGist;
  title: string;
  summary: string | null;
  proximityLabel: string;
  titleClass: string;
  bodyClass: string;
  footerBorderClass: string;
  locationIconColor: string;
  locationTextClass: string;
  chevronIconColor: string;
  onMedia: boolean;
}) {
  return (
    <>
      <div className="flex flex-col gap-1">
        <GistFeelBadge feel={gist.feel} onMedia={onMedia} />
        <h2 className={`line-clamp-3 ${titleClass}`}>{title}</h2>
      </div>
      {summary ? <p className={`line-clamp-3 ${bodyClass}`}>{summary}</p> : null}

      <div className={`mt-1 flex flex-row items-center justify-between gap-3 pt-3 ${footerBorderClass}`}>
        <span className="inline-flex items-center gap-1.5">
          <IonIcon icon={ionIcons['location-outline']} size={16} color={locationIconColor} />
          <span className={locationTextClass}>{proximityLabel}</span>
        </span>
        <IonIcon icon={ionIcons['chevron-forward']} size={16} color={chevronIconColor} />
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

function TextGistGlow({ dark }: { dark: boolean }) {
  const color = dark ? DARK_GLOW_GREEN : LIGHT_GLOW_GREEN;
  const peak = dark ? 0.16 : 0.2;
  return (
    <>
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

function GistsAtmosphereLabel({ dark }: { dark: boolean }) {
  return (
    <div className="pointer-events-none flex flex-row items-center gap-2">
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: dark ? DARK_GLOW_GREEN : LIGHT_GLOW_GREEN }}
      />
      <span
        className="font-bold"
        style={{
          fontSize: 12,
          letterSpacing: 2,
          color: dark ? 'rgba(255,255,255,0.35)' : 'rgba(17,24,18,0.4)',
        }}
      >
        Gist
      </span>
    </div>
  );
}
