import { describe, expect, it } from 'vitest';

import {
  createGistTitleHistoryGroupState,
  inferGistTitleChangeKind,
  GIST_TITLE_TYPING_IDLE_MS,
  recordGistTitleHistoryEntry,
  type GistComposerHistoryEntry,
} from '@/features/gist/gist-composer-title-history';

describe('inferGistTitleChangeKind', () => {
  it('treats paste and full clear as separate kinds', () => {
    expect(inferGistTitleChangeKind('hi', 'hi there', true)).toBe('paste');
    expect(inferGistTitleChangeKind('hello', '', false)).toBe('deleteAll');
    expect(inferGistTitleChangeKind('h', 'he', false)).toBe('typing');
  });
});

describe('recordGistTitleHistoryEntry', () => {
  it('groups typing within the idle window into one undo entry', () => {
    const past: GistComposerHistoryEntry[] = [];
    const group = createGistTitleHistoryGroupState();
    const t0 = 1_000;

    recordGistTitleHistoryEntry(past, '', 'h', t0, 'typing', group);
    recordGistTitleHistoryEntry(past, 'h', 'he', t0 + 200, 'typing', group);
    recordGistTitleHistoryEntry(past, 'he', 'hel', t0 + 400, 'typing', group);

    expect(past).toEqual([{ field: 'title', previous: '', next: 'hel', kind: 'typing' }]);
  });

  it('starts a new typing group after the idle window', () => {
    const past: GistComposerHistoryEntry[] = [];
    const group = createGistTitleHistoryGroupState();
    const t0 = 5_000;

    recordGistTitleHistoryEntry(past, '', 'hello', t0, 'typing', group);
    recordGistTitleHistoryEntry(
      past,
      'hello',
      'hello!',
      t0 + GIST_TITLE_TYPING_IDLE_MS,
      'typing',
      group,
    );

    expect(past).toEqual([
      { field: 'title', previous: '', next: 'hello', kind: 'typing' },
      { field: 'title', previous: 'hello', next: 'hello!', kind: 'typing' },
    ]);
  });

  it('never merges paste or delete-all with typing', () => {
    const past: GistComposerHistoryEntry[] = [];
    const group = createGistTitleHistoryGroupState();
    const t0 = 2_000;

    recordGistTitleHistoryEntry(past, '', 'hello', t0, 'typing', group);
    recordGistTitleHistoryEntry(past, 'hello', 'hello world', t0 + 100, 'paste', group);
    recordGistTitleHistoryEntry(past, 'hello world', '', t0 + 200, 'deleteAll', group);

    expect(past).toHaveLength(3);
    expect(past[1]).toMatchObject({ kind: 'paste' });
    expect(past[2]).toMatchObject({ kind: 'deleteAll' });
  });
});