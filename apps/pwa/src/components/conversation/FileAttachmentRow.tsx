'use client';

import { AttachmentDownloadOverlay } from '@/components/conversation/AttachmentDownloadControl';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { fileAttachmentType, splitFileName } from '@/features/requests/file-attachment-type';
import { cn } from '@/lib/cn';
import { formatFileSizeBytes } from '@/lib/format';
import { useColors } from '@/theme/ThemeProvider';

/** Document card — a paper-shaped type badge, so it never reads as a photo or video tile. */
export function FileAttachmentRow({
  fileName,
  fileSize,
  onOpen,
  disabled = false,
  minWidth,
  download,
}: {
  fileName: string;
  fileSize: number | null | undefined;
  onOpen: () => void;
  disabled?: boolean;
  minWidth?: number;
  /** Set while the file is not on this device; `onOpen` then starts the download. */
  download?: {
    progress: number | null;
    busy: boolean;
    failed: boolean;
    onCancel: () => void;
    onRetry: () => void;
  };
}) {
  const colors = useColors();
  const type = fileAttachmentType(fileName);
  const { stem, ending } = splitFileName(fileName);

  // The progress ring holds its own cancel/retry button, so the card can't be a button then.
  const inProgress = Boolean(download && (download.busy || download.failed));
  const Card = inProgress ? 'div' : 'button';

  let status: string | null = null;
  if (download?.failed) status = 'Download failed';
  else if (download?.busy) {
    status =
      download.progress == null ? 'Downloading…' : `${Math.round(download.progress * 100)}%`;
  }
  const detail = [status, formatFileSizeBytes(fileSize), status ? null : type.label]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card
      {...(inProgress
        ? {}
        : {
            type: 'button' as const,
            'aria-label': `${download ? 'Download' : 'Open'} ${fileName}`,
            onClick: onOpen,
            disabled,
          })}
      style={minWidth ? { minWidth } : undefined}
      className="flex w-full self-stretch p-1.5 text-left active:opacity-90 disabled:opacity-50"
    >
      <span className="flex w-full min-w-0 flex-row items-center gap-3 rounded-xl border border-hairline bg-elevated p-2.5">
        <span
          className="relative flex h-14 w-12 shrink-0 items-end justify-center overflow-hidden rounded-lg pb-2"
          style={{ backgroundColor: type.color }}
        >
          {/* Folded page corner. */}
          <span
            className="absolute right-0 top-0 h-3.5 w-3.5 rounded-bl-md bg-white/35"
            aria-hidden
          />
          {inProgress && download ? (
            <AttachmentDownloadOverlay
              progress={download.progress}
              failed={download.failed}
              onCancel={download.onCancel}
              onRetry={download.onRetry}
            />
          ) : (
            <span className="text-[11px] font-bold leading-none tracking-wide text-white">
              {type.badge}
            </span>
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 text-sm font-semibold leading-5 text-ink">
            <span className="truncate whitespace-pre">{stem}</span>
            <span className="shrink-0">{ending}</span>
          </span>
          <span
            className={cn(
              'mt-0.5 block truncate text-xs tabular-nums',
              download?.failed ? 'text-danger' : 'text-muted',
            )}
          >
            {detail}
          </span>
        </span>

        {inProgress ? null : download ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface">
            <IonIcon icon={ionIcons['arrow-down']} size={20} color={colors.active} />
          </span>
        ) : (
          <IonIcon icon={ionIcons['open-outline']} size={20} color={colors.subtle} />
        )}
      </span>
    </Card>
  );
}
