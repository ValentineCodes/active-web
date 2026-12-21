'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { TextAreaField } from '@/components/ui/TextField';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import {
  SOMETHING_ELSE_ISSUE_ID,
  type ReportIssueOption,
} from '@/features/support/report-issue-options';
import { cn } from '@/lib/cn';
import { trackScrollIntoVisualViewport } from '@/lib/scroll-into-visual-viewport';
import { useColors } from '@/theme/ThemeProvider';

export type ReportIssueSubmitPayload = {
  issueId: string;
  comment: string;
};

type Props = {
  open: boolean;
  issues: ReportIssueOption[];
  onClose: () => void;
  onSubmit: (payload: ReportIssueSubmitPayload) => void;
};

export function ReportIssueModal({ open, issues, onClose, onSubmit }: Props) {
  const colors = useColors();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const detailsAnchorRef = useRef<HTMLDivElement>(null);
  const scrollTrackCleanupRef = useRef<(() => void) | null>(null);
  const somethingElseFocusTimerRef = useRef(0);
  const somethingElseFocusRafRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setComment('');
    }
  }, [open]);

  useEffect(() => {
    return () => {
      scrollTrackCleanupRef.current?.();
      scrollTrackCleanupRef.current = null;
      window.clearTimeout(somethingElseFocusTimerRef.current);
      cancelAnimationFrame(somethingElseFocusRafRef.current);
    };
  }, []);

  const requiresComment = selectedId === SOMETHING_ELSE_ISSUE_ID;
  const canSend = selectedId !== null && (!requiresComment || comment.trim().length > 0);

  const scrollDetailsIntoView = (focusTextarea: HTMLTextAreaElement | null) => {
    const anchor = detailsAnchorRef.current;
    if (!anchor) return;
    const target =
      focusTextarea ?? (anchor.querySelector('textarea') instanceof HTMLTextAreaElement
        ? (anchor.querySelector('textarea') as HTMLTextAreaElement)
        : anchor);

    scrollTrackCleanupRef.current?.();
    scrollTrackCleanupRef.current = trackScrollIntoVisualViewport(target, {
      gapPx: 16,
      durationMs: 450,
    });
  };

  const focusSomethingElseDetails = () => {
    window.clearTimeout(somethingElseFocusTimerRef.current);
    cancelAnimationFrame(somethingElseFocusRafRef.current);

    const startDelayMs = 450;
    let attempts = 0;

    const focusTarget = () => {
      const anchor = detailsAnchorRef.current;
      const textarea = anchor?.querySelector('textarea');
      if (textarea instanceof HTMLTextAreaElement) {
        try {
          textarea.focus({ preventScroll: true });
        } catch {
          textarea.focus();
        }
        scrollDetailsIntoView(textarea);
        return;
      }
      attempts += 1;
      if (attempts < 24) {
        somethingElseFocusRafRef.current = requestAnimationFrame(focusTarget);
      }
    };

    somethingElseFocusTimerRef.current = window.setTimeout(focusTarget, startDelayMs);
  };

  useLayoutEffect(() => {
    if (!open || !selectedId) return;

    let cancelled = false;
    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        scrollDetailsIntoView(null);
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
    };
  }, [open, selectedId]);

  const sendReport = () => {
    if (!selectedId || !canSend) return;
    onSubmit({ issueId: selectedId, comment: comment.trim() });
    onClose();
  };

  return (
    <VaulSheet
      open={open}
      onClose={onClose}
      tall
      keyboardAwareFooter
      contentClassName="pb-2"
      footer={
        <div className="flex flex-row gap-2">
          <Button label="Cancel" variant="ghost" className="flex-1" onClick={onClose} />
          <Button
            label="Send report"
            variant="active"
            corner="2xl"
            className="flex-1"
            disabled={!canSend}
            onClick={sendReport}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <header className="flex flex-col gap-2">
          <h2 id="report-issue-title" className="text-2xl font-bold tracking-tight text-ink">
            Report an issue
          </h2>
          <p className="text-sm leading-relaxed text-muted">How would you describe it?</p>
        </header>

        <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="report-issue-title">
          {issues.map((issue) => {
            const selected = selectedId === issue.id;
            return (
              <button
                key={issue.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setSelectedId(issue.id);
                  if (issue.id === SOMETHING_ELSE_ISSUE_ID) {
                    focusSomethingElseDetails();
                  }
                }}
                className={cn(
                  'flex flex-row items-center gap-3 rounded-2xl border px-4 py-3.5 text-left active:opacity-90',
                  selected ? 'border-active bg-active-soft' : 'border-hairline bg-surface',
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                    selected ? 'border-active bg-active' : 'border-hairline bg-elevated',
                  )}
                  aria-hidden
                >
                  {selected ? (
                    <IonIcon icon={ionIcons.checkmark} size={12} color={colors.onBrand} />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 text-base font-medium text-ink">{issue.label}</span>
              </button>
            );
          })}
        </div>

        {selectedId ? (
          <div ref={detailsAnchorRef} className="scroll-mt-4">
            <TextAreaField
              label={requiresComment ? 'Tell us more' : 'Details (optional)'}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              onFocus={(event) => scrollDetailsIntoView(event.currentTarget)}
              placeholder={
                requiresComment
                  ? 'Describe what happened so we can help'
                  : 'Add context if helpful'
              }
            />
          </div>
        ) : null}
      </div>
    </VaulSheet>
  );
}