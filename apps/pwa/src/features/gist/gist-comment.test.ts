import { describe, expect, it } from 'vitest';

import {
  gistCommentFromRow,
  gistCommentThreadFromBrowseRow,
  patchGistCommentReaction,
} from '@/features/gist/gist-comment';

describe('gist comments', () => {
  it('maps browse rows onto comment threads with nested replies', () => {
    const thread = gistCommentThreadFromBrowseRow({
      comment_id: 'c1',
      gist_id: 'g1',
      parent_comment_id: null,
      user_id: 'u1',
      author_display_name: 'Alex',
      author_avatar_path: null,
      body: 'Parent',
      like_count: 2,
      dislike_count: 0,
      viewer_reaction: 'like',
      created_at: '2026-01-02T00:00:00Z',
      pinned_at: '2026-01-02T00:00:00Z',
      gist_owner_display_name: 'Owner',
      gist_owner_liked: false,
      replies: [
        {
          comment_id: 'c2',
          gist_id: 'g1',
          parent_comment_id: 'c1',
          user_id: 'u2',
          author_display_name: 'Sam',
          author_avatar_path: null,
          body: 'Reply',
          like_count: 1,
          dislike_count: 1,
          viewer_reaction: null,
          created_at: '2026-01-02T01:00:00Z',
        },
      ],
    });

    expect(thread.comment_id).toBe('c1');
    expect(thread.like_count).toBe(2);
    expect(thread.viewer_reaction).toBe('like');
    expect(thread.replies).toHaveLength(1);
    expect(thread.replies[0]?.body).toBe('Reply');
    expect(thread.pinned_at).toBe('2026-01-02T00:00:00Z');
    expect(thread.gist_owner_display_name).toBe('Owner');
    expect(thread.replies[0]?.gist_owner_liked).toBe(false);
  });

  it('patches comment reaction fields', () => {
    const comment = gistCommentFromRow({
      comment_id: 'c1',
      gist_id: 'g1',
      user_id: 'u1',
      body: 'Hi',
      created_at: '2026-01-01T00:00:00Z',
      pinned_at: null,
      gist_owner_display_name: null,
      gist_owner_liked: false,
    });

    const patched = patchGistCommentReaction(comment, {
      like_count: 5,
      dislike_count: 1,
      viewer_reaction: 'dislike',
    });
    expect(patched.like_count).toBe(5);
    expect(patched.viewer_reaction).toBe('dislike');
  });
});