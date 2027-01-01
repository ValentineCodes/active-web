import { useQuery } from '@tanstack/react-query';

import { useOptionalUserId } from '@/features/auth/use-user-id';
import { supabase } from '@/lib/supabase/client';

export type RatingTarget = { requestId: string } | { assignmentId: string };

/** The rating the viewer already left for a request or assignment, or `null`. */
export function useMyRating(target: RatingTarget) {
  const userId = useOptionalUserId();
  const column = 'requestId' in target ? 'request_id' : 'project_assignment_id';
  const id = 'requestId' in target ? target.requestId : target.assignmentId;

  return useQuery({
    queryKey: ['my-rating', userId, column, id],
    enabled: Boolean(userId && id),
    // Never reuse a cached "not rated yet": it would bring the form back after submitting.
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ratings')
        .select('stars, comment')
        .eq(column, id)
        .eq('rater_id', userId as string)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
