import { createSupabaseServerClient } from '@/lib/supabase/server';

export type AdminServiceFeePolicy = {
  ratePercent: number;
  updatedAt: string | null;
};

export async function fetchAdminServiceFeePolicy(): Promise<AdminServiceFeePolicy> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_get_service_fee_policy');
  if (error) throw error;
  if (!data || typeof data !== 'object') {
    throw new Error('Service fee policy unavailable');
  }
  const body = data as { rate: number; updated_at: string | null };
  return { ratePercent: Math.round(Number(body.rate) * 10000) / 100, updatedAt: body.updated_at };
}
