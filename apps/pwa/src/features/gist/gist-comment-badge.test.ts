import { describe, expect, it } from 'vitest';

import {
  GIST_COMMENT_PINNED_BADGE_OCTICON,
  gistCommentLikedByLabel,
  gistCommentOwnerLikedForViewer,
  gistCommentPinnedByLabel,
  gistCommentRowBadge,
} from '@/features/gist/gist-comment-badge';

describe('gist comment row badges', () => {
  it('shows pinned by the gist owner above the author name slot', () => {
    expect(gistCommentPinnedByLabel('Ugochukwu Oga')).toBe('Pinned by Ugochukwu Oga');
    const badge = gistCommentRowBadge({
      pinned_at: '2026-01-01T00:00:00Z',
      gist_owner_display_name: 'Ugochukwu Oga',
      gist_owner_liked: true,
    });
    expect(badge).toEqual({ kind: 'pinned', label: 'Pinned by Ugochukwu Oga' });
    expect(GIST_COMMENT_PINNED_BADGE_OCTICON).toBe('pin');
  });

  it('shows liked by the gist owner when not pinned', () => {
    expect(gistCommentLikedByLabel('Ugochukwu Oga')).toBe('Liked by Ugochukwu Oga');
    const badge = gistCommentRowBadge({
      pinned_at: null,
      gist_owner_display_name: 'Ugochukwu Oga',
      gist_owner_liked: true,
    });
    expect(badge).toEqual({ kind: 'liked', label: 'Liked by Ugochukwu Oga' });
  });

  it('returns no badge when neither pinned nor owner-liked', () => {
    expect(
      gistCommentRowBadge({
        pinned_at: null,
        gist_owner_display_name: 'Ugochukwu Oga',
        gist_owner_liked: false,
      }),
    ).toBeNull();
  });

  it('hides the liked badge when the viewer is the gist owner', () => {
    expect(gistCommentOwnerLikedForViewer(true, true)).toBe(false);
    expect(gistCommentOwnerLikedForViewer(true, false)).toBe(true);
    expect(
      gistCommentRowBadge({
        pinned_at: null,
        gist_owner_display_name: 'Ugochukwu Oga',
        gist_owner_liked: true,
        viewerIsGistOwner: true,
      }),
    ).toBeNull();
    expect(
      gistCommentRowBadge({
        pinned_at: '2026-01-01T00:00:00Z',
        gist_owner_display_name: 'Ugochukwu Oga',
        gist_owner_liked: true,
        viewerIsGistOwner: true,
      }),
    ).toEqual({ kind: 'pinned', label: 'Pinned by Ugochukwu Oga' });
  });
});