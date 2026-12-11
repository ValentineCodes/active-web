'use client';

import { useState } from 'react';

import { PhotoSourceButton } from '@/components/create-flow/wizard-chrome';
import { IconButton } from '@/components/ui/IconButton';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

export type PostMediaSheetMode = 'capture' | 'library';

function MediaKindRow({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: IonIconName;
  onClick: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full flex-row items-center gap-4 rounded-2xl py-3 text-left active:opacity-80 disabled:opacity-45"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-active-soft">
        <IonIcon icon={ionIcons[icon]} size={22} color={colors.active} />
      </span>
      <span className="text-base font-semibold text-ink">{label}</span>
    </button>
  );
}

type SheetProps = {
  open: boolean;
  mode: PostMediaSheetMode;
  onClose: () => void;
  disabled?: boolean;
  onTakePhoto: () => void;
  onRecordVideo: () => void;
  onChoosePhoto: () => void;
  onChooseVideo: () => void;
};

export function RequestPostMediaSourceSheet({
  open,
  mode,
  onClose,
  disabled,
  onTakePhoto,
  onRecordVideo,
  onChoosePhoto,
  onChooseVideo,
}: SheetProps) {
  const isCapture = mode === 'capture';
  const title = isCapture ? 'Capture' : 'Gallery';

  return (
    <VaulSheet open={open} onClose={onClose} dismissible={!disabled} elevated>
      <div className="relative flex flex-col gap-1 pb-2">
        <div className="absolute right-0 top-0">
          <IconButton icon="close" accessibilityLabel="Close" onClick={onClose} size={36} iconSize={22} />
        </div>
        <h2 className="pr-10 text-xl font-bold text-ink">{title}</h2>
        <p className="mb-2 text-sm text-muted">
          {isCapture
            ? 'Take a photo or record a short video (10 seconds max).'
            : 'Choose one photo or one video from your library.'}
        </p>
        {isCapture ? (
          <>
            <MediaKindRow
              icon="camera-outline"
              label="Take photo"
              disabled={disabled}
              onClick={() => {
                onClose();
                onTakePhoto();
              }}
            />
            <MediaKindRow
              icon="videocam-outline"
              label="Record video"
              disabled={disabled}
              onClick={() => {
                onClose();
                onRecordVideo();
              }}
            />
          </>
        ) : (
          <>
            <MediaKindRow
              icon="images-outline"
              label="Choose photo"
              disabled={disabled}
              onClick={() => {
                onClose();
                onChoosePhoto();
              }}
            />
            <MediaKindRow
              icon="play-circle-outline"
              label="Choose video"
              disabled={disabled}
              onClick={() => {
                onClose();
                onChooseVideo();
              }}
            />
          </>
        )}
      </div>
    </VaulSheet>
  );
}

type ActionsProps = {
  disabled?: boolean;
  loading?: boolean;
  onTakePhoto: () => void;
  onRecordVideo: () => void;
  onChoosePhoto: () => void;
  onChooseVideo: () => void;
};

export function RequestPostMediaActions({
  disabled,
  loading,
  onTakePhoto,
  onRecordVideo,
  onChoosePhoto,
  onChooseVideo,
}: ActionsProps) {
  const [sheetMode, setSheetMode] = useState<PostMediaSheetMode | null>(null);

  return (
    <>
      <div className="flex flex-row gap-3">
        <PhotoSourceButton
          icon="camera-outline"
          label="Capture"
          disabled={disabled || loading}
          onClick={() => setSheetMode('capture')}
        />
        <PhotoSourceButton
          icon="images-outline"
          label="Gallery"
          disabled={disabled || loading}
          onClick={() => setSheetMode('library')}
        />
      </div>
      {loading ? <p className="text-sm text-muted">Reading video…</p> : null}
      <RequestPostMediaSourceSheet
        open={sheetMode !== null}
        mode={sheetMode ?? 'capture'}
        onClose={() => setSheetMode(null)}
        disabled={disabled || loading}
        onTakePhoto={onTakePhoto}
        onRecordVideo={onRecordVideo}
        onChoosePhoto={onChoosePhoto}
        onChooseVideo={onChooseVideo}
      />
    </>
  );
}