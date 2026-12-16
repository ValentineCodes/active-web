import { useCallback, useRef, useState } from 'react';
import { Dimensions, Modal, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import {
  OverflowMenuItems,
  type OverflowMenuItem,
} from '@/components/ui/OverflowMenuItems';
import { overflowIconForMenuLabel } from '@/features/social/overflow-menu-icons';
import { useColors } from '@/theme';

type MenuAction = { label: string; onPress: () => void; destructive?: boolean };

const FEED_OVERFLOW_HIT_SLOP = { top: 10, right: 10, bottom: 10, left: 10 } as const;

type Props = {
  menuActions: MenuAction[];
  accessibilityLabel?: string;
  lightIcon?: boolean;
  expandedHitTarget?: boolean;
  crossAlign?: 'start' | 'center';
};

export function PostOverflowMenuButton({
  menuActions,
  accessibilityLabel = 'Post options',
  lightIcon,
  expandedHitTarget = false,
  crossAlign = 'start',
}: Props) {
  const colors = useColors();
  const buttonRef = useRef<View>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{ top: number; right: number } | null>(null);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setMenuAnchor(null);
  }, []);

  const overflowItems: OverflowMenuItem[] = menuActions.map((action) => ({
    label: action.label,
    icon: overflowIconForMenuLabel(action.label),
    destructive: action.destructive,
    onPress: action.onPress,
  }));

  const onMenuAction = useCallback(
    (action: OverflowMenuItem) => {
      closeMenu();
      action.onPress();
    },
    [closeMenu],
  );

  if (!menuActions.length) return null;

  const openMenu = () => {
    buttonRef.current?.measureInWindow((x, y, width, height) => {
      const windowWidth = Dimensions.get('window').width;
      setMenuAnchor({ top: y + height + 4, right: windowWidth - x - width });
      setMenuOpen(true);
    });
  };

  return (
    <>
      <View
        ref={buttonRef}
        style={{ zIndex: 4 }}
        className={crossAlign === 'center' ? 'pointer-events-auto self-center' : 'pointer-events-auto self-start'}
      >
        <Pressable
          onPress={(event) => {
            event.stopPropagation?.();
            openMenu();
          }}
          hitSlop={expandedHitTarget ? FEED_OVERFLOW_HIT_SLOP : undefined}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          className="h-10 w-10 items-center justify-center rounded-full active:opacity-70"
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={22}
            color={lightIcon ? '#ffffff' : colors.ink}
          />
        </Pressable>
      </View>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={closeMenu}>
        <Pressable className="flex-1 bg-black/20" onPress={closeMenu}>
          {menuAnchor ? (
            <View
              className="absolute items-end"
              style={{ top: menuAnchor.top, right: menuAnchor.right }}
              pointerEvents="box-none"
            >
              <OverflowMenuItems comfortable actions={overflowItems} onAction={onMenuAction} />
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </>
  );
}