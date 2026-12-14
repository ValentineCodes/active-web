/**
 * Apple does not document an exact typing idle interval for Notes. UITextView/NSTextView
 * undo grouping cites a system-defined pause before starting a new undo group (see Apple Text
 * undo docs). When that constant is unavailable outside UIKit/AppKit, 1 second is the closest
 * commonly cited equivalent for sealing a typing burst into one undo unit.
 */
export const GIST_TITLE_TYPING_IDLE_MS = 1_000;

/** Matches UITextView/NSTextView: typing runs vs paste and full clear as separate undo groups. */
export type GistTitleChangeKind = 'typing' | 'paste' | 'deleteAll';

export type GistTitleHistoryEntry = {
  field: 'title';
  previous: string;
  next: string;
  kind: GistTitleChangeKind;
};

export type GistComposerHistoryEntry = GistTitleHistoryEntry | { field: 'body' };

export type GistTitleHistoryGroupState = {
  lastChangeAt: number;
};

export function createGistTitleHistoryGroupState(): GistTitleHistoryGroupState {
  return { lastChangeAt: 0 };
}

export function inferGistTitleChangeKind(
  previous: string,
  next: string,
  pasted: boolean,
): GistTitleChangeKind {
  if (pasted) return 'paste';
  if (previous.length > 0 && next === '') return 'deleteAll';
  return 'typing';
}

/** Appends or merges a title change into `past`. Returns whether a new stack entry was added. */
export function recordGistTitleHistoryEntry(
  past: GistComposerHistoryEntry[],
  previous: string,
  next: string,
  now: number,
  kind: GistTitleChangeKind,
  groupState: GistTitleHistoryGroupState,
): boolean {
  const last = past.at(-1);
  const withinIdle =
    groupState.lastChangeAt > 0 && now - groupState.lastChangeAt < GIST_TITLE_TYPING_IDLE_MS;

  if (
    kind === 'typing' &&
    last?.field === 'title' &&
    last.kind === 'typing' &&
    withinIdle &&
    last.next === previous
  ) {
    last.next = next;
    groupState.lastChangeAt = now;
    return false;
  }

  past.push({ field: 'title', previous, next, kind });
  groupState.lastChangeAt = now;
  return true;
}