import { GIST_COMMENT_PINNED_BADGE_OCTICON } from '@/features/gist/gist-comment-badge';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

export function gistCommentPinOverflowMenuAction(
  isPinned: boolean,
  onTogglePin: () => void,
): OverflowMenuAction {
  return {
    label: isPinned ? 'Unpin' : 'Pin',
    octicon: GIST_COMMENT_PINNED_BADGE_OCTICON,
    onPress: onTogglePin,
  };
}