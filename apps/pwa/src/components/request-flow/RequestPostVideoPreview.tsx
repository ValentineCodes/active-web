'use client';

import { useState } from 'react';

import { WizardMediaRemoveButton } from '@/components/create-flow/wizard-chrome';
import { MediaViewer } from '@/components/media/MediaViewer';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';

type Props = {
  uri: string;
  posterUri?: string | null;
  onRemove?: () => void;
  removeDisabled?: boolean;
  className?: string;
};

export function RequestPostVideoPreview({ uri, posterUri, onRemove, removeDisabled, className }: Props) {
  const [viewerOpen, setViewerOpen] = useState(false);

  return (
    <>
      <div
        className={
          className ?? 'relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-black'
        }
      >
        {posterUri ? (
          <img
            src={posterUri}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        ) : null}
        <video
          key={uri}
          src={uri}
          className="pointer-events-none relative z-[1] h-full w-full object-cover"
          muted
          playsInline
          loop
          preload="metadata"
        />
        <button
          type="button"
          aria-label="Play video"
          className="absolute inset-0 z-[2] flex items-center justify-center active:opacity-95"
          onClick={() => setViewerOpen(true)}
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/50">
            <IonIcon icon={ionIcons.play} size={28} color="#ffffff" />
          </span>
        </button>
        {onRemove ? (
          <WizardMediaRemoveButton
            accessibilityLabel="Remove video"
            disabled={removeDisabled}
            onClick={onRemove}
          />
        ) : null}
      </div>
      {viewerOpen ? (
        <MediaViewer
          items={[
            {
              path: '',
              kind: 'video',
              uri,
              accessibilityLabel: 'Post video',
            },
          ]}
          initialIndex={0}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
    </>
  );
}