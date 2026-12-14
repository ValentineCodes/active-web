'use client';

import { useCallback } from 'react';

import { consumeCreateComposerReturn } from '@/features/navigation/create-tab-return';
import { useRouter } from '@/lib/navigation';

function isCreateWizardPath(pathname: string) {
  return (
    pathname === '/request/new' ||
    pathname.startsWith('/request/new/') ||
    pathname === '/project/new' ||
    pathname.startsWith('/project/new/') ||
    pathname === '/gist/new' ||
    pathname.startsWith('/gist/new/')
  );
}

/**
 * Leaves request/project create screens. Prefers the tab the user came from (create tab flow),
 * then history back, then /home when back would be a no-op (common after replace navigations).
 */
export function useExitCreateWizard() {
  const router = useRouter();

  return useCallback(() => {
    const tabReturn = consumeCreateComposerReturn();
    if (tabReturn) {
      router.push(tabReturn);
      return;
    }

    router.back();

    if (typeof window === 'undefined') return;
    window.setTimeout(() => {
      if (isCreateWizardPath(window.location.pathname)) {
        router.push('/home');
      }
    }, 350);
  }, [router]);
}