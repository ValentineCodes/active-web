import type { OcticonName } from '@/components/ui/OcticonIcon';

export const GIST_COMMENT_PINNED_BADGE_OCTICON: OcticonName = 'pin';

export type GistCommentRowBadge =
  | { kind: 'pinned'; label: string }
  | { kind: 'liked'; label: string }
  | null;

export function gistCommentPinnedByLabel(gistOwnerDisplayName: string | null): string {
  const name = gistOwnerDisplayName?.trim() || 'the author';
  return `Pinned by ${name}`;
}

export function gistCommentLikedByLabel(gistOwnerDisplayName: string | null): string {
  const name = gistOwnerDisplayName?.trim() || 'the author';
  return `Liked by ${name}`;
}

export function gistCommentOwnerLikedForViewer(
  gistOwnerLiked: boolean,
  viewerIsGistOwner: boolean,
): boolean {
  if (viewerIsGistOwner) return false;
  return gistOwnerLiked;
}

export function gistCommentRowBadge(input: {
  pinned_at: string | null;
  gist_owner_display_name: string | null;
  gist_owner_liked: boolean;
  viewerIsGistOwner?: boolean;
}): GistCommentRowBadge {
  if (input.pinned_at) {
    return { kind: 'pinned', label: gistCommentPinnedByLabel(input.gist_owner_display_name) };
  }
  if (
    gistCommentOwnerLikedForViewer(input.gist_owner_liked, Boolean(input.viewerIsGistOwner))
  ) {
    return { kind: 'liked', label: gistCommentLikedByLabel(input.gist_owner_display_name) };
  }
  return null;
}