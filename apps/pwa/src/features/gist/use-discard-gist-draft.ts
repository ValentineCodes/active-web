import { useCallback, useEffect, useRef } from 'react';

import { clearGistDraft } from '@/features/gist/gist-draft-storage';
import { releaseAllGistLocalMedia } from '@/features/gist/gist-local-media';
import { useUserId } from '@/features/auth/use-user-id';

export function useDiscardGistDraftOnLeave() {
  const userId = useUserId();
  const discardedRef = useRef(false);

  const discardGistDraft = useCallback(() => {
    if (discardedRef.current) return;
    discardedRef.current = true;
    if (userId) clearGistDraft(userId);
    releaseAllGistLocalMedia();
  }, [userId]);

  useEffect(() => {
    return () => {
      discardGistDraft();
    };
  }, [discardGistDraft]);

  return discardGistDraft;
}