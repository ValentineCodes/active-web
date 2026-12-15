export type GistViewerReaction = 'like' | 'dislike';

export type GistReactionCounts = {
  like_count: number;
  dislike_count: number;
};

export const EMPTY_GIST_REACTION_COUNTS: GistReactionCounts = {
  like_count: 0,
  dislike_count: 0,
};

export function parseGistReactionCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.max(0, Math.trunc(parsed));
  }
  return 0;
}

export function normalizeGistReactionCounts(
  counts: Partial<GistReactionCounts> | null | undefined,
): GistReactionCounts {
  return {
    like_count: parseGistReactionCount(counts?.like_count),
    dislike_count: parseGistReactionCount(counts?.dislike_count),
  };
}

export function nextGistViewerReaction(
  current: GistViewerReaction | null,
  pressed: GistViewerReaction,
): GistViewerReaction | null {
  return current === pressed ? null : pressed;
}

/** Optimistic count delta when toggling before a reactions API acknowledges. */
export function gistReactionCountsAfterToggle(
  counts: GistReactionCounts,
  currentReaction: GistViewerReaction | null,
  pressed: GistViewerReaction,
): GistReactionCounts {
  let { like_count, dislike_count } = normalizeGistReactionCounts(counts);
  if (currentReaction === 'like') like_count -= 1;
  if (currentReaction === 'dislike') dislike_count -= 1;
  const reaction = nextGistViewerReaction(currentReaction, pressed);
  if (reaction === 'like') like_count += 1;
  if (reaction === 'dislike') dislike_count += 1;
  return { like_count, dislike_count };
}

export function parseGistViewerReaction(value: unknown): GistViewerReaction | null {
  return value === 'like' || value === 'dislike' ? value : null;
}

/**
 * Merge server counts with local-only viewer state for guests.
 * Signed-in viewers use server-authoritative counts from `browse_gist`.
 */
export function reconcileGistReactionCounts(
  serverCounts: GistReactionCounts,
  localReaction: GistViewerReaction | null,
  options?: { serverAuthoritative?: boolean },
): GistReactionCounts {
  const normalizedServer = normalizeGistReactionCounts(serverCounts);
  if (options?.serverAuthoritative) {
    return normalizedServer;
  }
  let { like_count, dislike_count } = normalizedServer;
  if (localReaction === 'like') like_count += 1;
  if (localReaction === 'dislike') dislike_count += 1;
  return { like_count, dislike_count };
}

export type GistViewerReactionSeed = {
  counts: GistReactionCounts;
  viewerReaction?: GistViewerReaction | null;
};

/** Seeds local reaction UI from browse_gist (global counts + viewer reaction). */
export function initialGistViewerReactionUi(
  gistId: string,
  server: GistViewerReactionSeed,
  options: { persistToServer: boolean },
): { reaction: GistViewerReaction | null; counts: GistReactionCounts } {
  const counts = normalizeGistReactionCounts(server.counts);
  if (options.persistToServer) {
    return {
      reaction: server.viewerReaction ?? null,
      counts,
    };
  }
  const reaction = readGistViewerReaction(gistId);
  return {
    reaction,
    counts: reconcileGistReactionCounts(counts, reaction),
  };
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