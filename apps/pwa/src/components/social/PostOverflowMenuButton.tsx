'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { OverflowMenuItems } from '@/components/social/OverflowMenuItems';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  menuActions: OverflowMenuAction[];
  accessibilityLabel?: string;
  className?: string;
  style?: CSSProperties;
  lightIcon?: boolean;
};

export function PostOverflowMenuButton({
  menuActions,
  accessibilityLabel = 'Post options',
  className,
  style,
  lightIcon,
}: Props) {
  const colors = useColors();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  if (!menuActions.length) return null;

  return (
    <div
      ref={menuRef}
      className={cn('relative z-[4] pointer-events-auto', className)}
      style={style}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={accessibilityLabel}
        onClick={() => setMenuOpen((open) => !open)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-70"
      >
        <IonIcon
          icon={ionIcons['ellipsis-horizontal']}
          size={22}
          color={lightIcon ? '#ffffff' : colors.ink}
        />
      </button>
      {menuOpen ? (
        <div className="absolute right-0 top-full mt-1">
          <OverflowMenuItems
            comfortable
            actions={menuActions}
            onAction={(action) => {
              setMenuOpen(false);
              action.onPress();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}