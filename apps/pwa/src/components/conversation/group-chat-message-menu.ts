import { ionIcons } from '@/components/ui/ion-icons';
import type { OcticonName } from '@/components/ui/OcticonIcon';
import { overflowMenuIcons } from '@/features/social/overflow-menu-actions';

export type GroupChatMessageMenuActions = {
  failedOutboundOnly?: boolean;
  onResendFailed?: () => void;
  onDeleteFailedOutbound?: () => void;
  canPin: boolean;
  isPinned: boolean;
  canLocalDelete: boolean;
  canReport: boolean;
  canBlockMember: boolean;
  blockMemberIsUnblock?: boolean;
  onReply: () => void;
  onPin: () => void;
  onUnpin: () => void;
  onLocalDelete: () => void;
  onReport: () => void;
  onBlockMember: () => void;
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

const REPORT_ICON: GroupChatMessageSheetActionIcon = {
  type: 'ion',
  src: ionIcons[overflowMenuIcons.reportPost],
};

const BLOCK_ICON: GroupChatMessageSheetActionIcon = {
  type: 'ion',
  src: ionIcons[overflowMenuIcons.block],
};

const RESEND_ICON: GroupChatMessageSheetActionIcon = {
  type: 'ion',
  src: ionIcons['arrow-redo-outline'],
};

export function groupChatMessageSheetActions(
  actions: GroupChatMessageMenuActions,
): GroupChatMessageSheetAction[] {
  if (
    actions.failedOutboundOnly &&
    actions.onResendFailed &&
    actions.onDeleteFailedOutbound
  ) {
    return [
      { label: 'Resend', icon: RESEND_ICON, onPress: actions.onResendFailed },
      {
        label: 'Delete',
        icon: DELETE_ICON,
        destructive: true,
        onPress: actions.onDeleteFailedOutbound,
      },
    ];
  }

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
  if (actions.canReport) {
    items.push({ label: 'Report', icon: REPORT_ICON, onPress: actions.onReport });
  }
  if (actions.canBlockMember) {
    const isUnblock = Boolean(actions.blockMemberIsUnblock);
    items.push({
      label: isUnblock ? 'Unblock' : 'Block',
      icon: BLOCK_ICON,
      destructive: !isUnblock,
      onPress: actions.onBlockMember,
    });
  }
  if (actions.canLocalDelete) {
    items.push({
      label: 'Delete',
      icon: DELETE_ICON,
      destructive: true,
      onPress: actions.onLocalDelete,
    });
  }
  return items;
}