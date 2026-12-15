import { gistCommentPinOverflowMenuAction } from '@/features/gist/gist-comment-pin-overflow-action';
import {
  POST_OVERFLOW_REPORT_LABEL,
  POST_OVERFLOW_SHARE_LABEL,
} from '@/features/social/post-overflow-constants';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';

export type GistCommentOverflowMenuActionsInput = {
  isOwn: boolean;
  isTopLevel: boolean;
  isGistAuthor: boolean;
  isPinned: boolean;
  onShare: () => void;
  onReport: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onTogglePin?: () => void;
};

export function buildGistCommentOverflowMenuActions(
  input: GistCommentOverflowMenuActionsInput,
): OverflowMenuAction[] {
  const actions: OverflowMenuAction[] = [
    {
      label: POST_OVERFLOW_SHARE_LABEL,
      icon: overflowMenuIcons.share,
      onPress: input.onShare,
    },
  ];

  if (input.isGistAuthor && input.isTopLevel && input.onTogglePin) {
    actions.push(gistCommentPinOverflowMenuAction(input.isPinned, input.onTogglePin));
  }

  if (input.isOwn) {
    if (input.onEdit) {
      actions.push({
        label: 'Edit',
        icon: overflowMenuIcons.edit,
        onPress: input.onEdit,
      });
    }
    if (input.onDelete) {
      actions.push({
        label: 'Delete',
        icon: overflowMenuIcons.delete,
        destructive: true,
        onPress: input.onDelete,
      });
    }
  } else {
    actions.push({
      label: POST_OVERFLOW_REPORT_LABEL,
      icon: overflowMenuIcons.reportPost,
      onPress: input.onReport,
    });
  }

  return actions;
}