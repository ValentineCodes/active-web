import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

type UpdateBody = {
  ratePercent?: number;
  idempotencyKey?: string;
};

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_get_service_fee_policy');
  if (error) {
    const status = error.code === '42501' ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const body = (await request.json()) as UpdateBody;
  const idempotencyKey = body.idempotencyKey?.trim() ?? '';
  if (!idempotencyKey) {
    return NextResponse.json({ error: 'idempotencyKey is required' }, { status: 400 });
  }
  const ratePercent = body.ratePercent;
  if (typeof ratePercent !== 'number' || !(ratePercent >= 0 && ratePercent <= 30)) {
    return NextResponse.json({ error: 'Rate must be between 0% and 30%' }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_update_service_fee_policy', {
    p_rate: ratePercent / 100,
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    const status = error.code === '42501' ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json(data);
}
