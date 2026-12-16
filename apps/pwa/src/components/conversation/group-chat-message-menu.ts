import { ionIcons } from '@/components/ui/ion-icons';
import type { OcticonName } from '@/components/ui/OcticonIcon';
import { overflowMenuIcons } from '@/features/social/overflow-menu-actions';

export type GroupChatMessageMenuActions = {
  canPin: boolean;
  isPinned: boolean;
  canDelete: boolean;
  onReply: () => void;
  onPin: () => void;
  onUnpin: () => void;
  onDelete: () => void;
  onCopy: () => void;
};

export type GroupChatMessageSheetActionIcon =
  | { type: 'ion'; src: string }
  | { type: 'octicon'; name: OcticonName };

export type GroupChatMessageSheetAction = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  icon: GroupChatMessageSheetActionIcon;
};

const REPLY_ICON: GroupChatMessageSheetActionIcon = {
  type: 'ion',
  src: ionIcons['undo-outline'],
};

const COPY_ICON: GroupChatMessageSheetActionIcon = {
  type: 'ion',
  src: ionIcons['copy-outline'],
};

const PIN_ICON: GroupChatMessageSheetActionIcon = {
  type: 'octicon',
  name: 'pin',
};

const UNPIN_ICON: GroupChatMessageSheetActionIcon = {
  type: 'octicon',
  name: 'pin-slash',
};

const DELETE_ICON: GroupChatMessageSheetActionIcon = {
  type: 'ion',
  src: ionIcons[overflowMenuIcons.delete],
};

export function groupChatMessageSheetActions(
  actions: GroupChatMessageMenuActions,
): GroupChatMessageSheetAction[] {
  const items: GroupChatMessageSheetAction[] = [
    { label: 'Reply', icon: REPLY_ICON, onPress: actions.onReply },
    { label: 'Copy', icon: COPY_ICON, onPress: actions.onCopy },
  ];
  if (actions.canPin) {
    if (actions.isPinned) {
      items.push({ label: 'Unpin', icon: UNPIN_ICON, onPress: actions.onUnpin });
    } else {
      items.push({ label: 'Pin', icon: PIN_ICON, onPress: actions.onPin });
    }
  }
  if (actions.canDelete) {
    items.push({
      label: 'Delete',
      icon: DELETE_ICON,
      destructive: true,
      onPress: actions.onDelete,
    });
  }
  return items;
}