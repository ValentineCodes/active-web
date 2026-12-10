'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';

type Props = {
  reportId: string;
  isOpen: boolean;
};

export function ContentReportActions({ reportId, isOpen }: Props) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [findings, setFindings] = useState('');
  const [escalationReason, setEscalationReason] = useState('');
  const [queueStatus, setQueueStatus] = useState('under_review');
  const [adminId, setAdminId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const post = async (path: string, body: Record<string, unknown>) => {
    setError(null);
    setLoading(true);
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? 'Action failed');
      }
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Action failed');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) {
    return <p className="text-sm text-muted">This listing report is closed.</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-ink">Assignment</h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <input
            value={adminId}
            onChange={(event) => setAdminId(event.target.value)}
            placeholder="Support admin user id (optional)"
            className="min-w-[16rem] rounded-lg border border-border px-3 py-2 text-sm"
          />
          <Button
            disabled={loading}
            onClick={() =>
              void post(`/api/admin/content-reports/${reportId}/assign`, {
                adminId: adminId.trim() || null,
              })
            }
          >
            Save assignee
          </Button>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-ink">Queue status</h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <select
            value={queueStatus}
            onChange={(event) => setQueueStatus(event.target.value)}
            className="rounded-lg border border-border px-3 py-2 text-sm"
          >
            <option value="triage">Triage</option>
            <option value="under_review">Under review</option>
            <option value="awaiting_info">Awaiting information</option>
            <option value="escalated">Escalated</option>
          </select>
          {queueStatus === 'escalated' ? (
            <input
              value={escalationReason}
              onChange={(event) => setEscalationReason(event.target.value)}
              placeholder="Escalation reason (min 10 chars)"
              className="min-w-[16rem] rounded-lg border border-border px-3 py-2 text-sm"
            />
          ) : null}
          <Button
            disabled={loading}
            onClick={() =>
              void post(`/api/admin/content-reports/${reportId}/investigation`, {
                queueStatus,
                reason: queueStatus === 'escalated' ? escalationReason : null,
              })
            }
          >
            Update status
          </Button>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-ink">Internal note</h3>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="mt-2 min-h-24 w-full rounded-lg border border-border px-3 py-2 text-sm"
        />
        <Button
          className="mt-2"
          disabled={loading || note.trim().length < 3}
          onClick={() =>
            void post(`/api/admin/content-reports/${reportId}/notes`, { body: note.trim() })
          }
        >
          Add note
        </Button>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-ink">Resolve</h3>
        <textarea
          value={findings}
          onChange={(event) => setFindings(event.target.value)}
          placeholder="Findings (min 10 characters)"
          className="mt-2 min-h-24 w-full rounded-lg border border-border px-3 py-2 text-sm"
        />
        <Button
          className="mt-2"
          disabled={loading || findings.trim().length < 10}
          onClick={() =>
            void post(`/api/admin/content-reports/${reportId}/resolve`, {
              outcome: 'resolved',
              adminNote: findings.trim(),
              idempotencyKey: `${reportId}:${Date.now()}`,
            })
          }
        >
          Mark resolved
        </Button>
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}