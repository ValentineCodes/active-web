import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';

export const GIST_DELETE_OVERFLOW_LABEL = 'Delete';

/** Appends owner-only Delete overflow action (opens confirm sheet; does not delete immediately). */
export function withGistOwnerDeleteMenuAction(
  actions: OverflowMenuAction[],
  options: { isOwnGist: boolean; onRequestDelete: () => void },
): OverflowMenuAction[] {
  if (!options.isOwnGist) return actions;
  return [
    ...actions,
    {
      label: GIST_DELETE_OVERFLOW_LABEL,
      icon: overflowMenuIcons.delete,
      onPress: options.onRequestDelete,
      destructive: true,
    },
  ];
}