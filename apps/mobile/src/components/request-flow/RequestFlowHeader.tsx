import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  OverflowMenuItems,
  type OverflowMenuItem,
} from '@/components/ui/OverflowMenuItems';
import { Header } from '@/components/ui/Header';
import { IconButton } from '@/components/ui/IconButton';
import { overflowIconForMenuLabel } from '@/features/social/overflow-menu-icons';

export function RequestFlowHeader({
  title,
  onBack,
  menuActions,
}: {
  title: string;
  onBack: () => void;
  menuActions?: { label: string; onPress: () => void; destructive?: boolean }[];
}) {
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = useState(false);

  const overflowItems = useMemo((): OverflowMenuItem[] => {
    if (!menuActions?.length) return [];
    return menuActions.map((action) => ({
      label: action.label,
      icon: overflowIconForMenuLabel(action.label),
      destructive: action.destructive,
      onPress: action.onPress,
    }));
  }, [menuActions]);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  const onMenuAction = useCallback(
    (action: OverflowMenuItem) => {
      closeMenu();
      action.onPress();
    },
    [closeMenu],
  );

  const onMore = overflowItems.length ? () => setMenuOpen(true) : undefined;

  return (
    <>
      <Header
        title={title}
        onBack={onBack}
        right={
          onMore ? (
            <IconButton
              icon="ellipsis-horizontal"
              accessibilityLabel="More options"
              onPress={onMore}
            />
          ) : undefined
        }
      />

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={closeMenu}>
        <Pressable className="flex-1 bg-black/20" onPress={closeMenu}>
          <View
            className="items-end px-4"
            style={{ paddingTop: insets.top + 52 }}
            pointerEvents="box-none"
          >
            <OverflowMenuItems comfortable actions={overflowItems} onAction={onMenuAction} />
          </View>
        </Pressable>
      </Modal>
    </>
  );
}