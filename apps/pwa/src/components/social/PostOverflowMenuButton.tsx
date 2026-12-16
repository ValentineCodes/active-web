'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

import { OverflowMenuItems } from '@/components/social/OverflowMenuItems';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import {
  postOverflowPanelPosition,
  type PostOverflowPanelPosition,
} from '@/features/social/post-overflow-menu-position';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  menuActions: OverflowMenuAction[];
  accessibilityLabel?: string;
  className?: string;
  style?: CSSProperties;
  lightIcon?: boolean;
  /** Larger touch target (home feed cards) without shifting postcard row layout. */
  expandedHitTarget?: boolean;
  /** Vertically center in flex parents (e.g. conversation headers). Default top-aligns for feed rows. */
  crossAlign?: 'start' | 'center';
};

export function PostOverflowMenuButton({
  menuActions,
  accessibilityLabel = 'Post options',
  className,
  style,
  lightIcon,
  expandedHitTarget = false,
  crossAlign = 'start',
}: Props) {
  const colors = useColors();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPosition, setPanelPosition] = useState<PostOverflowPanelPosition | null>(null);

  const updatePanelPosition = () => {
    const anchor = menuRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const panelHeight = panelRef.current?.getBoundingClientRect().height ?? 0;
    setPanelPosition(
      postOverflowPanelPosition(rect, panelHeight, {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  };

  useLayoutEffect(() => {
    if (!menuOpen) {
      setPanelPosition(null);
      return;
    }
    updatePanelPosition();
  }, [menuOpen, menuActions]);

  useLayoutEffect(() => {
    if (!menuOpen) return;
    const raf = requestAnimationFrame(() => updatePanelPosition());
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
    };
  }, [menuOpen, menuActions]);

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
        'relative shrink-0 pointer-events-auto',
        crossAlign === 'center' ? 'self-center' : 'self-start',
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
        className={cn(
          'inline-flex items-center justify-center rounded-full active:opacity-70',
          expandedHitTarget ? 'h-12 w-12 -m-1' : 'h-10 w-10',
        )}
      >
        <IonIcon
          icon={ionIcons['ellipsis-horizontal']}
          size={22}
          color={lightIcon ? '#ffffff' : colors.ink}
        />
      </button>
      {menuOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              className="fixed z-[60]"
              style={{
                top: panelPosition?.top ?? 0,
                right: panelPosition?.right ?? 8,
                visibility: panelPosition ? 'visible' : 'hidden',
              }}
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