import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { type Href, router } from 'expo-router';

import {
  OverflowMenuItems,
  type OverflowMenuItem,
} from '@/components/ui/OverflowMenuItems';
import { IconButton } from '@/components/ui/IconButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function ProfilePageHeaderActions() {
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = useState(false);

  const menuActions = useMemo<OverflowMenuItem[]>(
    () => [
      {
        label: 'Reviews',
        icon: 'star-outline',
        onPress: () => router.push('/profile/reviews' as Href),
      },
      {
        label: 'Saved places',
        icon: 'location-outline',
        onPress: () => router.push('/profile/locations' as Href),
      },
      {
        label: 'Bank accounts',
        icon: 'receipt-outline',
        onPress: () => router.push('/profile/bank-accounts' as Href),
      },
      {
        label: 'Wallet',
        icon: 'wallet-outline',
        onPress: () => router.push('/wallet' as Href),
      },
      {
        label: 'Settings',
        icon: 'settings-outline',
        onPress: () => router.push('/settings' as Href),
      },
    ],
    [],
  );

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  const onMenuAction = useCallback(
    (action: OverflowMenuItem) => {
      closeMenu();
      action.onPress();
    },
    [closeMenu],
  );

  return (
    <View className="shrink-0 flex-row items-center gap-4">
      <IconButton
        icon="create-outline"
        variant="surface"
        accessibilityLabel="Edit profile"
        onPress={() => router.push('/profile/edit')}
      />
      <IconButton
        icon="ellipsis-horizontal"
        variant="surface"
        accessibilityLabel="More options"
        onPress={() => setMenuOpen(true)}
      />

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable className="flex-1 bg-black/20" onPress={closeMenu}>
          <View
            className="items-end px-4"
            style={{ paddingTop: insets.top + 52 }}
            pointerEvents="box-none"
          >
            <OverflowMenuItems comfortable actions={menuActions} onAction={onMenuAction} />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}