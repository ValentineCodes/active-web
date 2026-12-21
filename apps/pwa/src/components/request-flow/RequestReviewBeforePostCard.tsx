'use client';

import { WizardPostMediaSlot } from '@/components/request-flow/WizardPostMediaSlot';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';

export function RequestReviewBeforePostCard({
  title,
  description,
  amountLabel,
  whenLabel,
  locationLabel,
  tagSlugs,
  previewUri,
  videoPreviewUri,
  videoPosterPreviewUri,
  onBrowseMedia,
  onRemovePhoto,
  onRemoveVideo,
  removePhotoDisabled,
  removeVideoDisabled,
  mediaLoading,
  reviewHeading = 'Review before posting',
}: {
  title: string;
  description: string;
  amountLabel: string | null;
  whenLabel: string;
  locationLabel: string;
  tagSlugs: string[];
  previewUri?: string | null;
  videoPreviewUri?: string | null;
  videoPosterPreviewUri?: string | null;
  onBrowseMedia: () => void;
  onRemovePhoto?: () => void;
  onRemoveVideo?: () => void;
  removePhotoDisabled?: boolean;
  removeVideoDisabled?: boolean;
  mediaLoading?: boolean;
  reviewHeading?: string;
}) {
  const mediaDisabled = removePhotoDisabled || removeVideoDisabled;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-hairline bg-elevated p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">{reviewHeading}</p>
      <WizardPostMediaSlot
        photoUri={previewUri}
        videoUri={videoPreviewUri}
        videoPosterUri={videoPosterPreviewUri}
        photoAlt="Selected request photo"
        onBrowse={onBrowseMedia}
        onRemovePhoto={onRemovePhoto}
        onRemoveVideo={onRemoveVideo}
        disabled={mediaDisabled}
        loading={mediaLoading}
      />
      <p className="break-words text-xl font-bold leading-7 text-ink">{title}</p>
      {description ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-5 text-muted">{description}</p>
      ) : null}
      <div className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1 pt-1">
        {amountLabel ? <span className="text-base font-bold text-active">{amountLabel}</span> : null}
        <span className="text-sm text-muted">·</span>
        <span className="text-sm text-muted">{whenLabel}</span>
        <span className="text-sm text-muted">·</span>
        <span className="text-sm text-muted">{locationLabel}</span>
      </div>
      <RequestTagsLine slugs={tagSlugs} />
    </div>
  );
}
