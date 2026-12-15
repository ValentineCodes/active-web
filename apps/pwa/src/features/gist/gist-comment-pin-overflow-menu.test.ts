import { describe, expect, it, vi } from 'vitest';

import { buildGistCommentOverflowMenuActions } from '@/features/gist/gist-comment-overflow-menu-actions';
import { gistCommentPinOverflowMenuAction } from '@/features/gist/gist-comment-pin-overflow-action';

describe('gistCommentPinOverflowMenuAction', () => {
  it('shows Pin or Unpin text with the pin octicon', () => {
    const onTogglePin = vi.fn();
    const pin = gistCommentPinOverflowMenuAction(false, onTogglePin);
    const unpin = gistCommentPinOverflowMenuAction(true, onTogglePin);

    expect(pin.iconOnly).toBeUndefined();
    expect(pin.label).toBe('Pin');
    expect(unpin.label).toBe('Unpin');
    expect('octicon' in pin && pin.octicon).toBe('pin');

    pin.onPress();
    expect(onTogglePin).toHaveBeenCalledOnce();
  });
});

describe('buildGistCommentOverflowMenuActions', () => {
  const noop = vi.fn();

  it('orders Share, Pin, Edit, Delete when the gist author owns a top-level comment', () => {
    const actions = buildGistCommentOverflowMenuActions({
      isOwn: true,
      isTopLevel: true,
      isGistAuthor: true,
      isPinned: false,
      onShare: noop,
      onReport: noop,
      onEdit: noop,
      onDelete: noop,
      onTogglePin: noop,
    });
    expect(actions.map((a) => a.label)).toEqual(['Share', 'Pin', 'Edit', 'Delete']);
    expect(actions.at(-1)?.label).toBe('Delete');
    expect(actions.at(-1)?.destructive).toBe(true);
  });

  it('orders Share, Pin, Report for a gist author on someone else’s comment', () => {
    const actions = buildGistCommentOverflowMenuActions({
      isOwn: false,
      isTopLevel: true,
      isGistAuthor: true,
      isPinned: true,
      onShare: noop,
      onReport: noop,
      onTogglePin: noop,
    });
    expect(actions.map((a) => a.label)).toEqual(['Share', 'Unpin', 'Report']);
  });
});