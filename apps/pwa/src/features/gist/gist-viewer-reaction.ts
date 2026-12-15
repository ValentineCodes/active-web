export type GistViewerReaction = 'like' | 'dislike';

export function nextGistViewerReaction(
  current: GistViewerReaction | null,
  pressed: GistViewerReaction,
): GistViewerReaction | null {
  return current === pressed ? null : pressed;
}

const storageKey = (gistId: string) => `gist-viewer-reaction:${gistId}`;

export function readGistViewerReaction(gistId: string): GistViewerReaction | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(storageKey(gistId));
  return raw === 'like' || raw === 'dislike' ? raw : null;
}

export function writeGistViewerReaction(gistId: string, reaction: GistViewerReaction | null) {
  if (typeof window === 'undefined') return;
  const key = storageKey(gistId);
  if (reaction === null) {
    window.localStorage.removeItem(key);
    return;
  }
  window.localStorage.setItem(key, reaction);
}