'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import type { AdminServiceFeePolicy } from '@/lib/admin/service-fee-policy';

type Props = {
  initial: AdminServiceFeePolicy;
};

export function ServiceFeePolicyPanel({ initial }: Props) {
  const router = useRouter();
  const [percent, setPercent] = useState(String(initial.ratePercent));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setPercent(String(initial.ratePercent));
  }, [initial]);

  const save = async () => {
    setError(null);
    setMessage(null);
    const ratePercent = Number(percent);
    if (percent.trim() === '' || !(ratePercent >= 0 && ratePercent <= 30)) {
      setError('Enter a rate between 0 and 30.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/admin/settings/service-fee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ratePercent,
          idempotencyKey: globalThis.crypto?.randomUUID?.() ?? `service-fee-${Date.now()}`,
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? 'Could not save service fee');
      }
      router.refresh();
      setMessage('Service fee saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save service fee');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-elevated p-4 shadow-card">
      <h3 className="text-lg font-semibold text-ink">Service fee</h3>
      <p className="mt-1 text-sm text-muted">
        Taken from the worker&apos;s payment on requests and projects. At 0% the app shows no
        fee. Already locked request and milestone payments keep their fee; other project payments use
        the rate at the time they are released.
      </p>

      <label className="mt-4 block max-w-40 text-sm">
        <span className="font-medium text-ink">Rate (%, 0 to 30)</span>
        <input
          className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2"
          inputMode="decimal"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
        />
      </label>

      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mt-3 text-sm text-green-700">{message}</p> : null}

      <div className="mt-4">
        <Button variant="primary" loading={saving} onClick={() => void save()}>
          Save service fee
        </Button>
      </div>
    </section>
  );
}
