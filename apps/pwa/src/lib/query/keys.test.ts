import { describe, expect, it } from 'vitest';

import { queryKeys } from '@/lib/query/keys';

describe('browse gist query keys', () => {
  it('scopes cache entries per viewer user id', () => {
    const guest = queryKeys.browseGist('g1', 1, 2, null);
    const userA = queryKeys.browseGist('g1', 1, 2, 'user-a');
    const userB = queryKeys.browseGist('g1', 1, 2, 'user-b');
    expect(guest).toEqual(['browse-gist', 'g1', 1, 2, 'guest']);
    expect(userA).not.toEqual(userB);
    expect(queryKeys.browseGistReference('g1', null)).toEqual(['browse-gist-reference', 'g1', 'guest']);
    expect(queryKeys.browseGistReference('g1', 'user-a')).toEqual([
      'browse-gist-reference',
      'g1',
      'user-a',
    ]);
    expect(queryKeys.gistComments('g1', null)).toEqual(['gist-comments', 'g1', 'guest']);
    expect(queryKeys.gistComments('g1', 'user-a')).toEqual(['gist-comments', 'g1', 'user-a']);
  });
});