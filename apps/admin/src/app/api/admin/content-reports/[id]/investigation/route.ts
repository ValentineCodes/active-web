import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

type Body = {
  queueStatus?: string;
  reason?: string | null;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await request.json()) as Body;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_content_report_investigation', {
    p_report_id: id,
    p_queue_status: body.queueStatus as
      | 'triage'
      | 'under_review'
      | 'awaiting_info'
      | 'escalated',
    p_reason: body.reason ?? null,
  });

  if (error) {
    const status = error.code === '42501' ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({ ok: true });
}