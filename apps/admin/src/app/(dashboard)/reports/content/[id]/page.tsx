import Link from 'next/link';
import { format } from 'date-fns';
import { notFound } from 'next/navigation';

import { StatusBadge } from '@/components/admin/status-badge';
import { ContentReportActions } from '@/components/reports/content-report-actions';
import {
  CONTENT_REPORT_REASON_LABELS,
  fetchAdminContentReport,
} from '@/lib/admin/content-reports';
import { requireAdminSessionForPath } from '@/lib/admin/session';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export default async function ContentReportDetailPage({ params }: Props) {
  await requireAdminSessionForPath('/reports');
  const { id } = await params;

  let data: Awaited<ReturnType<typeof fetchAdminContentReport>>;
  try {
    data = await fetchAdminContentReport(id);
  } catch {
    notFound();
  }

  const report = data.report;
  const notes = data.notes ?? [];
  const isOpen = report.status === 'open';

  const subjectHref =
    report.subject_type === 'request'
      ? `/requests/${report.subject_id as string}`
      : `/projects/${report.subject_id as string}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/reports?type=listing" className="text-sm text-brand hover:text-brand-dark">
          ← Listing reports
        </Link>
        <h2 className="mt-1 text-2xl font-semibold text-ink">
          {CONTENT_REPORT_REASON_LABELS[report.reason as string] ?? (report.reason as string)}
        </h2>
        <p className="text-sm text-muted">{id}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <StatusBadge status={report.queue_label as string} />
          <StatusBadge status={report.status as string} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl border border-border bg-elevated p-4">
          <h3 className="text-sm font-semibold text-ink">Listing</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-muted">Subject</dt>
              <dd>
                <Link href={subjectHref} className="text-brand">
                  {(report.subject_title as string) ?? (report.subject_id as string)}
                </Link>
                <span className="text-muted"> ({report.subject_type as string})</span>
              </dd>
            </div>
            <div>
              <dt className="text-muted">Author</dt>
              <dd>
                <Link href={`/users/${report.subject_author_id as string}`} className="text-brand">
                  {(report.subject_author_name as string) ?? 'User'}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-muted">Reporter</dt>
              <dd>
                <Link href={`/users/${report.reported_by as string}`} className="text-brand">
                  {(report.reporter_name as string) ?? 'User'}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-muted">Submitted</dt>
              <dd>{format(new Date(report.created_at as string), 'PPpp')}</dd>
            </div>
          </dl>
          <p className="text-sm text-ink">{report.description as string}</p>
        </section>

        <section className="rounded-xl border border-border bg-elevated p-4">
          <ContentReportActions reportId={id} isOpen={isOpen} />
        </section>
      </div>

      <section className="rounded-xl border border-border bg-elevated p-4">
        <h3 className="text-sm font-semibold text-ink">Notes</h3>
        {notes.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No internal notes yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {notes.map((row) => (
              <li key={row.id as string} className="border-b border-border/60 pb-3 text-sm last:border-0">
                <p className="text-ink">{row.body as string}</p>
                <p className="mt-1 text-xs text-muted">
                  {(row.author_name as string) ?? 'Admin'} ·{' '}
                  {format(new Date(row.created_at as string), 'PPpp')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}