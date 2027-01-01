'use client';

import { useState } from 'react';

import { FundingWindowPicker } from '@/components/project-flow/ProjectWorkerFundingSheet';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import { koboToMajor } from '@/features/projects/project-funding';
import {
  usePreviewContributorRemoval,
  useStartContributorRemoval,
  type FundingWindowHours,
} from '@/features/projects/project-funding-api';
import { useMyWallet } from '@/features/wallet/api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

function money(kobo: number) {
  return formatMoney(koboToMajor(kobo), MARKET.currency);
}

const REASON_MAX = 500;

export function ProjectRemoveContributorSheet({
  projectId,
  contributor,
  onClose,
}: {
  projectId: string;
  contributor: { user_id: string; name: string } | null;
  onClose: () => void;
}) {
  const preview = usePreviewContributorRemoval(projectId, contributor?.user_id ?? null);
  const start = useStartContributorRemoval(projectId);
  const wallet = useMyWallet();
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'creator' | 'funding'>('creator');
  const [windowHours, setWindowHours] = useState<FundingWindowHours>(48);

  const required = preview.data?.required_kobo ?? 0;
  const blockers = preview.data?.blockers ?? [];
  const short =
    required > 0 &&
    mode === 'creator' &&
    wallet.isSuccess &&
    wallet.data.available < koboToMajor(required);
  const reasonOk = reason.trim().length >= 3;

  const close = () => {
    if (start.isPending) return;
    setReason('');
    setMode('creator');
    onClose();
  };

  return (
    <BottomSheet
      open={contributor !== null}
      title={`Remove ${contributor?.name ?? 'contributor'}`}
      onClose={close}
      dismissible={!start.isPending}
      footer={
        <div className="flex flex-col gap-2">
          <Button
            label={
              required === 0
                ? 'Remove now'
                : mode === 'creator'
                  ? `Pay ${money(required)} and remove`
                  : 'Open removal funding'
            }
            variant="danger"
            size="lg"
            corner="2xl"
            loading={start.isPending}
            disabled={
              start.isPending || !preview.isSuccess || blockers.length > 0 || !reasonOk || short
            }
            onClick={() =>
              start.mutate(
                {
                  userId: contributor!.user_id,
                  reason: reason.trim(),
                  mode,
                  expectedKobo: required,
                  windowHours,
                },
                {
                  onSuccess: () => {
                    toast.success(
                      required === 0 || mode === 'creator'
                        ? 'Contributor removed'
                        : 'Removal funding opened',
                    );
                    setReason('');
                    onClose();
                  },
                  onError: (error) => {
                    toast.error(toUserMessage(error));
                    void preview.refetch();
                  },
                },
              )
            }
          />
          <Button
            label="Keep contributor"
            variant="secondary"
            size="lg"
            corner="2xl"
            disabled={start.isPending}
            onClick={close}
          />
        </div>
      }
    >
      <div className="flex max-h-[55dvh] flex-col gap-4 overflow-y-auto">
        {preview.isPending ? <SkeletonBlock className="h-24 w-full rounded-2xl" /> : null}
        {preview.isError ? (
          <InlineError error={preview.error} onRetry={() => void preview.refetch()} />
        ) : null}
        {preview.data ? (
          <>
            {blockers.length > 0 ? (
              <ul className="flex flex-col gap-1 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-ink">
                {blockers.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-col gap-2 rounded-2xl bg-surface px-4 py-3 text-sm">
              <p className="flex justify-between gap-3">
                <span className="text-muted">Returned to them</span>
                <span className="font-semibold text-ink">{money(required)}</span>
              </p>
              {preview.data.lines.map((line) => (
                <p key={line.assignment_id} className="flex justify-between gap-3 text-muted">
                  <span>Securing {line.worker_name}&apos;s fee</span>
                  <span>{money(line.amount_kobo)}</span>
                </p>
              ))}
              {preview.data.paid_kobo > 0 ? (
                <p className="flex justify-between gap-3 text-muted">
                  <span>Already paid to workers (not returned)</span>
                  <span>{money(preview.data.paid_kobo)}</span>
                </p>
              ) : null}
              {preview.data.reserved_kobo > 0 ? (
                <p className="flex justify-between gap-3 text-muted">
                  <span>Open reservations released</span>
                  <span>{money(preview.data.reserved_kobo)}</span>
                </p>
              ) : null}
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">Reason</span>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value.slice(0, REASON_MAX))}
                rows={3}
                className="w-full resize-none rounded-2xl bg-surface px-4 py-3 text-base text-ink outline-none"
                placeholder="They will see this"
              />
            </label>

            {required > 0 ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm font-semibold text-ink">
                  Who replaces the money securing workers?
                </p>
                <div className="flex gap-2">
                  {(
                    [
                      ['creator', 'I will pay it'],
                      ['funding', 'Ask contributors'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={mode === value}
                      className={cn(
                        'flex-1 rounded-xl px-4 py-2.5 text-base font-semibold active:opacity-90',
                        mode === value
                          ? 'border border-active bg-surface text-active'
                          : 'bg-surface text-muted',
                      )}
                      onClick={() => setMode(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {mode === 'funding' ? (
                  <>
                    <FundingWindowPicker value={windowHours} onChange={setWindowHours} />
                    <p className="text-sm text-muted">
                      They are removed only when the full amount is committed. Replacement funders get
                      a vote on those workers.
                    </p>
                  </>
                ) : null}
                {short ? (
                  <p className="text-sm text-danger">Add money to your wallet to pay this.</p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
