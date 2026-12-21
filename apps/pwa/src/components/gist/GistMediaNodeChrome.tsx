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
  iconColor,
  pressed,
}: {
  icon: IonIconName;
  accessibilityLabel: string;
  onClick?: () => void;
  iconColor?: string;
  pressed?: boolean;
}) {
  const colors = useColors();
  const color = iconColor ?? colors.ink;

  return (
    <button
      type="button"
      aria-label={accessibilityLabel}
      aria-pressed={pressed}
      disabled={!onClick}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
      }}
      className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas/95 shadow-sm ring-1 ring-hairline active:opacity-90 disabled:opacity-100 dark:bg-elevated/95"
    >
      <IonIcon icon={ionIcons[icon]} size={22} color={color} />
    </button>
  );
}

export function GistMediaSelectedOverlayActions({
  replaceIcon,
  replaceLabel,
  onReplace,
  onDelete,
  cover,
}: {
  replaceIcon: IonIconName;
  replaceLabel: string;
  onReplace: () => void;
  onDelete: () => void;
  cover?: {
    active: boolean;
    onPress?: () => void;
  };
}) {
  const colors = useColors();

  return (
    <div className="absolute right-2 top-2 z-10 flex flex-row gap-3">
      {cover ? (
        <GistMediaOverlayIconButton
          icon={cover.active ? 'star' : 'star-outline'}
          accessibilityLabel={cover.active ? 'Cover media' : 'Use as cover'}
          iconColor={cover.active ? colors.warning : colors.ink}
          pressed={cover.active}
          onClick={cover.onPress}
        />
      ) : null}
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