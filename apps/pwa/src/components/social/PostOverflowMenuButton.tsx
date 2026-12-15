'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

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
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPosition, setPanelPosition] = useState<{ top: number; right: number } | null>(null);

  const updatePanelPosition = () => {
    const anchor = menuRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    setPanelPosition({
      top: rect.bottom + 4,
      right: Math.max(8, window.innerWidth - rect.right),
    });
  };

  useLayoutEffect(() => {
    if (!menuOpen) {
      setPanelPosition(null);
      return;
    }
    updatePanelPosition();
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    return () => {
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  if (!menuActions.length) return null;

  return (
    <div
      ref={menuRef}
      className={cn(
        'relative shrink-0 self-start pointer-events-auto',
        menuOpen ? 'z-50' : 'z-[4]',
        className,
      )}
      style={style}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={accessibilityLabel}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-70"
      >
        <IonIcon
          icon={ionIcons['ellipsis-horizontal']}
          size={22}
          color={lightIcon ? '#ffffff' : colors.ink}
        />
      </button>
      {menuOpen && panelPosition && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              className="fixed z-[60]"
              style={{ top: panelPosition.top, right: panelPosition.right }}
            >
              <OverflowMenuItems
                comfortable
                actions={menuActions}
                onAction={(action) => {
                  setMenuOpen(false);
                  action.onPress();
                }}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}