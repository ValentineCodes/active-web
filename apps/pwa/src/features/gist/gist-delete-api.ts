import { waitForSupabaseAuthReady } from '@/features/gist/gist-browse-api';
import { supabase } from '@/lib/supabase/client';

export async function deleteGist(gistId: string): Promise<void> {
  await waitForSupabaseAuthReady();
  const { error } = await supabase.rpc('delete_gist', { p_gist_id: gistId });
  if (error) throw error;
}