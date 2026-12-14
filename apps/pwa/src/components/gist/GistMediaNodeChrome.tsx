'use client';

import type { ReactNode, MouseEvent } from 'react';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function gistMediaNodeShellClass(selected: boolean) {
  return cn(
    'relative overflow-hidden rounded-2xl bg-surface',
    selected && 'gist-media-node-selected',
  );
}

function GistMediaOverlayIconButton({
  icon,
  accessibilityLabel,
  onClick,
}: {
  icon: IonIconName;
  accessibilityLabel: string;
  onClick: () => void;
}) {
  const colors = useColors();

  return (
    <button
      type="button"
      aria-label={accessibilityLabel}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas/95 shadow-sm ring-1 ring-hairline active:opacity-90 dark:bg-elevated/95"
    >
      <IonIcon icon={ionIcons[icon]} size={22} color={colors.ink} />
    </button>
  );
}

export function GistMediaSelectedOverlayActions({
  replaceIcon,
  replaceLabel,
  onReplace,
  onDelete,
}: {
  replaceIcon: IonIconName;
  replaceLabel: string;
  onReplace: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="absolute right-2 top-2 z-10 flex flex-row gap-3">
      <GistMediaOverlayIconButton icon={replaceIcon} accessibilityLabel={replaceLabel} onClick={onReplace} />
      <GistMediaOverlayIconButton icon="close" accessibilityLabel="Remove" onClick={onDelete} />
    </div>
  );
}

export function GistMediaNodeShell({
  selected,
  onSelect,
  children,
  'data-gist-media': dataGistMedia,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
  'data-gist-media'?: string;
}) {
  return (
    <div
      role="button"
      tabIndex={-1}
      data-gist-media={dataGistMedia}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={(event: MouseEvent<HTMLDivElement>) => {
        event.stopPropagation();
        onSelect();
      }}
      className={gistMediaNodeShellClass(selected)}
    >
      {children}
    </div>
  );
}