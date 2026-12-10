import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

type Body = {
  outcome?: string;
  adminNote?: string;
  idempotencyKey?: string;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await request.json()) as Body;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_resolve_content_report', {
    p_report_id: id,
    p_outcome: body.outcome ?? 'resolved',
    p_admin_note: body.adminNote ?? '',
    p_idempotency_key: body.idempotencyKey ?? `${id}:resolve`,
  });

  if (error) {
    const status = error.code === '42501' ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({ ok: true });
}