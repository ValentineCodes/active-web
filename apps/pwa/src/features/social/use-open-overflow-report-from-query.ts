'use client';

import { useEffect } from 'react';

import {
  OVERFLOW_ACTION_QUERY,
  OVERFLOW_ACTION_REPORT,
} from '@/features/social/post-overflow-constants';
import { useRouter, useSearchParams } from '@/lib/navigation';

export function useOpenOverflowReportFromQuery(setReportOpen: (open: boolean) => void) {
  const search = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    if (search.get(OVERFLOW_ACTION_QUERY) !== OVERFLOW_ACTION_REPORT) return;
    setReportOpen(true);
    router.replace(window.location.pathname);
  }, [router, search, setReportOpen]);
}