import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';

import { useRouter, useSearchParams } from '@/lib/navigation';

const ASSIGNMENT_RATE_PATH =
  /^\/project\/[^/]+\/assignment\/[^/]+\/rate\/?(\?.*)?$/;

export function projectDetailReturnToFromSearch(search: URLSearchParams): string | null {
  const raw = search.get('returnTo')?.trim();
  if (!raw || !raw.startsWith('/') || ASSIGNMENT_RATE_PATH.test(raw)) return null;
  return raw;
}

/** Back from project detail: honor ?returnTo=, skip landing on the assignment rate screen. */
export function useProjectDetailBack(fallbackHref = '/home') {
  const router = useRouter();
  const search = useSearchParams();
  const location = useLocation();

  return useCallback(() => {
    const fromQuery = projectDetailReturnToFromSearch(search);
    if (fromQuery) {
      router.replace(fromQuery);
      return;
    }

    const fromState =
      location.state &&
      typeof location.state === 'object' &&
      'returnTo' in location.state &&
      typeof (location.state as { returnTo?: unknown }).returnTo === 'string'
        ? (location.state as { returnTo: string }).returnTo.trim()
        : null;
    if (fromState && fromState.startsWith('/') && !ASSIGNMENT_RATE_PATH.test(fromState)) {
      router.replace(fromState);
      return;
    }

    router.back();
  }, [fallbackHref, location.state, router, search]);
}