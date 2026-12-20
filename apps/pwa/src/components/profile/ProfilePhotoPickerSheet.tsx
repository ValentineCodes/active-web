'use client';

import { useState } from 'react';

import { LiveProfilePhotoCapture } from '@/components/profile/LiveProfilePhotoCapture';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { InlineError } from '@/components/ui/StateView';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { uploadLiveProfilePhoto } from '@/features/profile/capture-live-profile-photo';
import { pickProfilePhotoFile } from '@/features/profile/profile-photo-browse';
import {
  squareCropFileToJpegBytes,
  uploadProfilePhotoFromLibrary,
} from '@/features/profile/pick-profile-photo';
import { useColors } from '@/theme/ThemeProvider';

function MediaKindRow({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: keyof typeof ionIcons;
  onClick: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full flex-row items-center gap-4 rounded-2xl px-2 py-3 text-left active:bg-surface disabled:opacity-50"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface">
        <IonIcon icon={ionIcons[icon]} size={22} color={colors.active} />
      </span>
      <span className="text-base font-semibold text-ink">{label}</span>
    </button>
  );
}

type Props = {
  open: boolean;
  onClose: () => void;
  userId: string;
  onSaved: () => void | Promise<void>;
};

export function ProfilePhotoPickerSheet({ open, onClose, userId, onSaved }: Props) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  const runLibraryPick = () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    void (async () => {
      try {
        const file = await pickProfilePhotoFile();
        if (!file) return;
        const bytes = await squareCropFileToJpegBytes(file);
        await uploadProfilePhotoFromLibrary(userId, bytes);
        await onSaved();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save the photo.');
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <>
      <VaulSheet open={open && !cameraOpen} onClose={handleClose} contentClassName="px-5 py-4">
        <div className="flex flex-col gap-4 pb-2">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-bold text-ink">Profile photo</h2>
            <p className="text-sm text-muted">Take a photo or choose one from your device.</p>
          </div>
          <div className="flex flex-col gap-1">
            <MediaKindRow
              icon="camera-outline"
              label="Take photo"
              disabled={busy}
              onClick={() => {
                setError(null);
                setCameraOpen(true);
              }}
            />
            <MediaKindRow
              icon="images-outline"
              label="Choose from library"
              disabled={busy}
              onClick={() => runLibraryPick()}
            />
          </div>
          {error ? <InlineError message={error} /> : null}
        </div>
      </VaulSheet>

      {cameraOpen ? (
        <LiveProfilePhotoCapture
          onClose={() => setCameraOpen(false)}
          onCaptured={(bytes) => {
            void (async () => {
              setBusy(true);
              setError(null);
              try {
                await uploadLiveProfilePhoto(userId, bytes);
                setCameraOpen(false);
                await onSaved();
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not save the photo.');
                setCameraOpen(false);
              } finally {
                setBusy(false);
              }
            })();
          }}
        />
      ) : null}
    </>
  );
}