import { describe, expect, it, vi } from 'vitest';

import {
  GIST_DELETE_OVERFLOW_LABEL,
  withGistOwnerDeleteMenuAction,
} from '@/features/gist/gist-detail-delete-menu';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

const shareAction: OverflowMenuAction = {
  label: 'Share',
  icon: 'share-outline',
  onPress: vi.fn(),
};

describe('withGistOwnerDeleteMenuAction', () => {
  it('does not add Delete for non-owners', () => {
    const actions = withGistOwnerDeleteMenuAction([shareAction], {
      isOwnGist: false,
      onRequestDelete: vi.fn(),
    });
    expect(actions).toEqual([shareAction]);
    expect(actions.some((a) => a.label === GIST_DELETE_OVERFLOW_LABEL)).toBe(false);
  });

  it('adds Delete for the gist owner without calling delete until pressed', () => {
    const onRequestDelete = vi.fn();
    const actions = withGistOwnerDeleteMenuAction([shareAction], {
      isOwnGist: true,
      onRequestDelete,
    });
    expect(actions).toHaveLength(2);
    const deleteAction = actions[1];
    expect(deleteAction?.label).toBe(GIST_DELETE_OVERFLOW_LABEL);
    expect(deleteAction?.destructive).toBe(true);
    expect(onRequestDelete).not.toHaveBeenCalled();
    deleteAction?.onPress();
    expect(onRequestDelete).toHaveBeenCalledOnce();
  });
});