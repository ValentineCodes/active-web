'use client';

import { useInfiniteQuery } from '@tanstack/react-query';

import { useSession } from '@/features/auth/use-session';
import {
  fetchGistCommentsPage,
  GIST_COMMENTS_PAGE_SIZE,
} from '@/features/gist/gist-comment-api';
import type { GistCommentThread } from '@/features/gist/gist-comment';
import { queryKeys } from '@/lib/query/keys';

export function useGistComments(gistId: string, options?: { enabled?: boolean }) {
  const id = gistId.trim();
  const { session, isAuthHydrated } = useSession();
  const viewerUserId = session?.user.id ?? null;

  return useInfiniteQuery({
    queryKey: queryKeys.gistComments(id, viewerUserId),
    enabled: (options?.enabled ?? true) && id.length > 0 && isAuthHydrated,
    initialPageParam: null as string | null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ pageParam }) => fetchGistCommentsPage(id, pageParam),
    getNextPageParam: (lastPage) => {
      const unpinned = lastPage.filter((thread) => !thread.pinned_at);
      if (unpinned.length < GIST_COMMENTS_PAGE_SIZE) return undefined;
      const oldest = unpinned[unpinned.length - 1];
      return oldest?.created_at ?? undefined;
    },
  });
}

export function flattenGistCommentThreads(
  pages: GistCommentThread[][] | undefined,
): GistCommentThread[] {
  if (!pages) return [];
  return pages.flat();
}