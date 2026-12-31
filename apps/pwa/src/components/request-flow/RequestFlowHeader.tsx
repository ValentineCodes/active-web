'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { OverflowMenuItems } from '@/components/social/OverflowMenuItems';
import { Header } from '@/components/ui/Header';
import { IconButton } from '@/components/ui/IconButton';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

export function RequestFlowHeader({
  title,
  onBack,
  menuActions,
  onChatPress,
  chatUnreadCount,
  chatAccessibilityLabel = 'Open project chat',
  leading,
}: {
  title: string;
  onBack: () => void;
  leading?: ReactNode;
  menuActions?: OverflowMenuAction[];
  onChatPress?: () => void;
  chatUnreadCount?: number;
  chatAccessibilityLabel?: string;
}) {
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

  const onMore = menuActions?.length
    ? () => {
        setMenuOpen((open) => !open);
      }
    : undefined;

  return (
    <div className="relative">
      <Header
        title={title}
        onBack={onBack}
        leading={leading}
        right={
          onChatPress || onMore ? (
            <div className="flex flex-row items-center gap-1">
              {onChatPress ? (
                <div className="relative">
                  <IconButton
                    icon="chatbubble-outline"
                    accessibilityLabel={chatAccessibilityLabel}
                    onClick={onChatPress}
                  />
                  {(chatUnreadCount ?? 0) > 0 ? (
                    <span
                      aria-hidden
                      className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border border-canvas bg-danger"
                    />
                  ) : null}
                </div>
              ) : null}
              {onMore ? (
                <div ref={menuRef} className="relative">
                  <IconButton
                    icon="ellipsis-horizontal"
                    accessibilityLabel="More options"
                    onClick={onMore}
                  />
                  {menuOpen ? (
                    <div className="absolute right-0 top-full z-50 mt-1">
                      <OverflowMenuItems
                        comfortable
                        actions={menuActions!}
                        onAction={(action) => {
                          setMenuOpen(false);
                          action.onPress();
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : undefined
        }
      />
    </div>
  );
}