'use client';

import { WizardPostMediaSlot } from '@/components/request-flow/WizardPostMediaSlot';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { MARKET } from '@/config';
import { formatMoney } from '@/lib/format';

export function ProjectReviewBeforePostCard({
  title,
  description,
  budgetMajor,
  minTargetMajor,
  minContributionMajor,
  deadlineLabel,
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
  reviewHeading = 'Review before creating',
}: {
  title: string;
  description: string;
  budgetMajor: number;
  minTargetMajor: number;
  minContributionMajor: number;
  deadlineLabel: string;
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
  const budgetLabel = formatMoney(budgetMajor, MARKET.currency);
  const minTargetLabel = formatMoney(minTargetMajor, MARKET.currency);
  const minContributionLabel = formatMoney(minContributionMajor, MARKET.currency);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-hairline bg-elevated p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">{reviewHeading}</p>
      <WizardPostMediaSlot
        photoUri={previewUri}
        videoUri={videoPreviewUri}
        videoPosterUri={videoPosterPreviewUri}
        photoAlt="Project photo"
        onBrowse={onBrowseMedia}
        onRemovePhoto={onRemovePhoto}
        onRemoveVideo={onRemoveVideo}
        disabled={mediaDisabled}
        loading={mediaLoading}
      />
      <p className="truncate text-xl font-bold text-ink">{title}</p>
      {description ? (
        <p className="line-clamp-2 text-sm leading-5 text-muted">{description}</p>
      ) : null}
      <div className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1 pt-1">
        <span className="text-base font-bold text-active">{budgetLabel}</span>
        <span className="text-sm text-muted">·</span>
        <span className="text-sm text-muted">Min. target {minTargetLabel}</span>
        <span className="text-sm text-muted">·</span>
        <span className="text-sm text-muted">Min. contribution {minContributionLabel}</span>
        <span className="text-sm text-muted">·</span>
        <span className="text-sm text-muted">{deadlineLabel}</span>
        <span className="text-sm text-muted">·</span>
        <span className="text-sm text-muted">{locationLabel}</span>
      </div>
      <RequestTagsLine slugs={tagSlugs} />
    </div>
  );
}