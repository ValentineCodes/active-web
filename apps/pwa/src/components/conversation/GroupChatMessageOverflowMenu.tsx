'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { OverflowMenuItems } from '@/components/social/OverflowMenuItems';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';
import { useColors } from '@/theme/ThemeProvider';

export type GroupChatMessageMenuActions = {
  canPin: boolean;
  canDelete: boolean;
  onReply: () => void;
  onPin: () => void;
  onDelete: () => void;
  onCopy: () => void;
};

const VIEWPORT_PAD = 8;

export function GroupChatMessageOverflowMenu({
  messageId,
  actions,
  align,
  isOpen,
  onOpenChange,
}: {
  messageId: string;
  actions: GroupChatMessageMenuActions;
  align: 'start' | 'end';
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const colors = useColors();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

  const menuActions = useMemo<OverflowMenuAction[]>(() => {
    const items: OverflowMenuAction[] = [
      { label: 'Reply', icon: overflowMenuIcons.edit, onPress: actions.onReply },
      { label: 'Copy', icon: 'copy-outline', onPress: actions.onCopy },
    ];
    if (actions.canPin) {
      items.push({ label: 'Pin message', octicon: 'pin', onPress: actions.onPin });
    }
    if (actions.canDelete) {
      items.push({
        label: 'Delete',
        icon: overflowMenuIcons.delete,
        destructive: true,
        onPress: actions.onDelete,
      });
    }
    return items;
  }, [actions]);

  useLayoutEffect(() => {
    if (!isOpen || !anchorRef.current || !menuRef.current) {
      setMenuPosition(null);
      return;
    }

    const anchor = anchorRef.current.getBoundingClientRect();
    const menu = menuRef.current.getBoundingClientRect();

    let top = anchor.top - menu.height - 4;
    if (top < VIEWPORT_PAD) {
      top = anchor.bottom + 4;
    }
    if (top + menu.height > window.innerHeight - VIEWPORT_PAD) {
      top = Math.max(VIEWPORT_PAD, window.innerHeight - VIEWPORT_PAD - menu.height);
    }

    let left = align === 'end' ? anchor.right - menu.width : anchor.left;
    if (left < VIEWPORT_PAD) {
      left = VIEWPORT_PAD;
    }
    if (left + menu.width > window.innerWidth - VIEWPORT_PAD) {
      left = window.innerWidth - VIEWPORT_PAD - menu.width;
    }

    setMenuPosition({ top, left });
  }, [align, isOpen, menuActions.length]);

  useEffect(() => {
    if (!isOpen) return;

    const close = () => onOpenChange(false);

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      close();
    };

    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [isOpen, onOpenChange]);

  const menuPanel =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={`group-chat-message-menu-${messageId}`}
            className="fixed z-50 min-w-40 rounded-xl border border-hairline bg-canvas py-1 shadow-lg"
            style={{
              top: menuPosition?.top ?? 0,
              left: menuPosition?.left ?? 0,
              visibility: menuPosition ? 'visible' : 'hidden',
            }}
          >
            <OverflowMenuItems
              actions={menuActions}
              onAction={(action) => {
                onOpenChange(false);
                action.onPress();
              }}
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative shrink-0 self-end pb-1">
      <button
        ref={anchorRef}
        type="button"
        aria-label="Message actions"
        aria-expanded={isOpen}
        aria-controls={isOpen ? `group-chat-message-menu-${messageId}` : undefined}
        onClick={() => onOpenChange(!isOpen)}
        className="rounded-full p-1 text-muted active:opacity-80"
      >
        <IonIcon icon={ionIcons['ellipsis-horizontal']} size={16} color={colors.muted} />
      </button>
      {menuPanel}
    </div>
  );
}