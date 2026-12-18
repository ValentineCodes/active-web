'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

const RING_SIZE = 48;
const RING_STROKE = 3;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function AttachmentDownloadPrompt({
  onDownload,
  label,
  className,
}: {
  onDownload: () => void;
  label: string;
  className?: string;
}) {
  const colors = useColors();

  return (
    <div className={cn('flex items-center justify-center bg-surface', className)}>
      <button
        type="button"
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          onDownload();
        }}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-elevated shadow-sm ring-1 ring-hairline active:opacity-90"
      >
        <IonIcon icon={ionIcons['arrow-down']} size={22} color={colors.active} />
      </button>
    </div>
  );
}

export function AttachmentDownloadOverlay({
  progress,
  failed,
  onCancel,
  onRetry,
}: {
  progress: number | null;
  failed: boolean;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const progressFraction =
    progress != null && Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : null;
  const ringOffset = failed
    ? RING_CIRCUMFERENCE
    : progressFraction != null
      ? RING_CIRCUMFERENCE * (1 - progressFraction)
      : RING_CIRCUMFERENCE * 0.25;
  const ringSpin = !failed && progressFraction == null;
  const progressStroke = failed ? 'rgba(255,120,120,0.95)' : '#ffffff';

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
      <div className="relative flex items-center justify-center" style={{ width: RING_SIZE, height: RING_SIZE }}>
        <svg
          width={RING_SIZE}
          height={RING_SIZE}
          className={cn('absolute inset-0', ringSpin ? 'animate-spin' : undefined)}
          aria-hidden
        >
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={RING_STROKE}
          />
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            stroke={progressStroke}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={ringOffset}
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          />
        </svg>
        <button
          type="button"
          aria-label={failed ? 'Retry download' : 'Cancel download'}
          onClick={(event) => {
            event.stopPropagation();
            if (failed) onRetry();
            else onCancel();
          }}
          className="relative flex h-8 w-8 items-center justify-center rounded-full bg-black/55 active:opacity-90"
        >
          <IonIcon
            icon={failed ? ionIcons['refresh-outline'] : ionIcons.close}
            size={failed ? 18 : 20}
            color="#ffffff"
          />
        </button>
      </div>
    </div>
  );
}