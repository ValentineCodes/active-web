import { useCallback, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { BottomSheetBackdrop, BottomSheetModal } from '@gorhom/bottom-sheet';
import type { BottomSheetBackdropProps } from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  groupChatMessageMenuActions,
  type GroupChatThreadActions,
} from '@/components/conversation/group-chat-thread-actions';
import { BottomSheetWindow } from '@/components/ui/BottomSheetWindow';
import { OverflowMenuItem, OverflowMenuItems } from '@/components/ui/OverflowMenuItems';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { useColors } from '@/theme';

function sheetActionsFromMenu(menu: ReturnType<typeof groupChatMessageMenuActions>): OverflowMenuItem[] {
  const items: OverflowMenuItem[] = [
    { label: 'Reply', icon: 'arrow-undo-outline', onPress: menu.onReply },
    { label: 'Copy', icon: 'copy-outline', onPress: menu.onCopy },
  ];
  if (menu.canPin) {
    items.push({
      label: menu.isPinned ? 'Unpin' : 'Pin',
      icon: menu.isPinned ? 'pin-outline' : 'pin-outline',
      onPress: menu.isPinned ? menu.onUnpin : menu.onPin,
    });
  }
  if (menu.canReport) {
    items.push({ label: 'Report', icon: 'flag-outline', onPress: menu.onReport });
  }
  if (menu.canBlockMember) {
    const unblock = Boolean(menu.blockMemberIsUnblock);
    items.push({
      label: unblock ? 'Unblock' : 'Block',
      icon: 'remove-circle-outline',
      destructive: !unblock,
      onPress: menu.onBlockMember,
    });
  }
  if (menu.canLocalDelete) {
    items.push({
      label: 'Delete',
      icon: 'trash-outline',
      destructive: true,
      onPress: menu.onLocalDelete,
    });
  }
  return items;
}

export function GroupChatMessageActionsSheet({
  message,
  viewerUserId,
  threadActions,
  onClose,
}: {
  message: RequestMessage | null;
  viewerUserId: string | null | undefined;
  threadActions: GroupChatThreadActions | null;
  onClose: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<BottomSheetModal>(null);
  const snapPoints = useMemo(() => ['35%'], []);

  const menu = useMemo(() => {
    if (!message || !threadActions) return null;
    return groupChatMessageMenuActions(message, viewerUserId, threadActions);
  }, [message, threadActions, viewerUserId]);

  const actions = useMemo(
    () => (menu ? sheetActionsFromMenu(menu) : []),
    [menu],
  );

  useEffect(() => {
    if (message) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.dismiss();
    }
  }, [message]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} />
    ),
    [],
  );

  const handleAction = useCallback((action: OverflowMenuItem) => {
    action.onPress();
    sheetRef.current?.dismiss();
  }, []);

  return (
    <BottomSheetModal
      ref={sheetRef}
      containerComponent={BottomSheetWindow}
      snapPoints={snapPoints}
      enablePanDownToClose
      onDismiss={onClose}
      backdropComponent={renderBackdrop}
      handleIndicatorStyle={{ backgroundColor: colors.hairline }}
    >
      <View style={{ paddingBottom: insets.bottom + 8, paddingHorizontal: 16 }}>
        <OverflowMenuItems actions={actions} onAction={handleAction} comfortable />
      </View>
    </BottomSheetModal>
  );
}