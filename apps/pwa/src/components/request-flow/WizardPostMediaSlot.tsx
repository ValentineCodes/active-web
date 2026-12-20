'use client';

import {
  WizardPhotoPreview,
  WizardPostMediaPlaceholder,
} from '@/components/create-flow/wizard-chrome';
import { RequestPostVideoPreview } from '@/components/request-flow/RequestPostVideoPreview';

export function WizardPostMediaSlot({
  photoUri,
  videoUri,
  videoPosterUri,
  onBrowse,
  onRemovePhoto,
  onRemoveVideo,
  disabled,
  loading,
  photoAlt = 'Selected photo',
}: {
  photoUri?: string | null;
  videoUri?: string | null;
  videoPosterUri?: string | null;
  onBrowse: () => void;
  onRemovePhoto?: () => void;
  onRemoveVideo?: () => void;
  disabled?: boolean;
  loading?: boolean;
  photoAlt?: string;
}) {
  if (photoUri) {
    return (
      <WizardPhotoPreview
        uri={photoUri}
        alt={photoAlt}
        onBrowse={onBrowse}
        browseDisabled={disabled || loading}
        onRemove={onRemovePhoto}
        removeDisabled={disabled}
      />
    );
  }

  if (videoUri) {
    return (
      <RequestPostVideoPreview
        uri={videoUri}
        posterUri={videoPosterUri}
        onBrowse={onBrowse}
        browseDisabled={disabled || loading}
        onRemove={onRemoveVideo}
        removeDisabled={disabled}
      />
    );
  }

  return <WizardPostMediaPlaceholder onBrowse={onBrowse} disabled={disabled} />;
}