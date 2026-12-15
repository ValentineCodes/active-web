'use client';

import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';

export type MyGistRow = Database['public']['Functions']['list_my_gists']['Returns'][number];

export function useMyGists(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: queryKeys.myGists,
    enabled: options?.enabled ?? true,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_my_gists', {
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return (data ?? []) as MyGistRow[];
    },
  });
}