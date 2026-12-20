'use client';

import { useLayoutEffect, useState, type RefObject } from 'react';

import { MediaViewer } from '@/components/media/MediaViewer';
import { IconButton } from '@/components/ui/IconButton';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function WizardProgress({ step, stepCount }: { step: number; stepCount: number }) {
  const progress = ((step + 1) / stepCount) * 100;
  return (
    <div className="mx-5 h-1 overflow-hidden rounded-full bg-surface">
      <div
        className="h-full rounded-full bg-active transition-[width] duration-200"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}

export function WizardHeader({
  title,
  step,
  stepCount,
  onClose,
  onBack,
}: {
  title: string;
  step: number;
  stepCount: number;
  onClose: () => void;
  onBack?: () => void;
}) {
  return (
    <header
      className="relative z-[140] flex shrink-0 flex-row items-center gap-2 bg-canvas px-4 py-3"
    >
      {onBack ? (
        <IconButton icon="chevron-back" variant="surface" accessibilityLabel="Go back" onClick={onBack} />
      ) : (
        <IconButton icon="close" variant="surface" accessibilityLabel="Close" onClick={onClose} />
      )}
      <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-ink">{title}</h1>
      <span className="min-w-10 text-right text-sm font-medium text-subtle">
        {step + 1} / {stepCount}
      </span>
    </header>
  );
}

export function StepTextArea({
  value,
  onChange,
  placeholder,
  maxLength,
  minHeight,
  textClassName,
  inputRef,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  maxLength: number;
  minHeight: number;
  textClassName: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  autoFocus?: boolean;
}) {
  return (
    <textarea
      ref={inputRef}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      maxLength={maxLength}
      rows={4}
      className={cn(
        'w-full resize-none rounded-2xl bg-surface px-4 py-4 text-ink outline-none placeholder:text-subtle',
        textClassName,
      )}
      style={{ minHeight }}
    />
  );
}

export function StepFieldError({ message }: { message: string }) {
  return <p className="text-sm text-danger">{message}</p>;
}

export function WizardWhenPill({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex-1 rounded-2xl px-4 py-4 text-center text-base font-semibold active:opacity-90',
        selected ? 'bg-active text-on-brand' : 'bg-surface text-ink',
      )}
    >
      {label}
    </button>
  );
}

export function useWizardStepFocus(
  step: number,
  focusStep: number,
  ref: RefObject<HTMLTextAreaElement | HTMLInputElement | null>,
  startDelayMs = 450,
) {
  useLayoutEffect(() => {
    if (step !== focusStep) return;

    let cancelled = false;
    let timeoutId = 0;
    let rafId = 0;
    let attempts = 0;

    const focusTarget = () => {
      if (cancelled) return;
      const el = ref.current;
      if (el) {
        try {
          el.focus({ preventScroll: true });
        } catch {
          el.focus();
        }
        return;
      }
      attempts += 1;
      if (attempts < 24) {
        rafId = requestAnimationFrame(focusTarget);
      }
    };

    timeoutId = window.setTimeout(() => {
      focusTarget();
    }, startDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
    };
  }, [focusStep, ref, startDelayMs, step]);
}

const wizardMediaOverlayIconButtonClass =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-canvas/95 shadow-sm ring-1 ring-hairline active:opacity-90 disabled:opacity-50 dark:bg-elevated/95';

export function WizardMediaOverlayActions({
  onBrowse,
  browseAccessibilityLabel,
  browseDisabled,
  onRemove,
  removeAccessibilityLabel,
  removeDisabled,
}: {
  onBrowse?: () => void;
  browseAccessibilityLabel?: string;
  browseDisabled?: boolean;
  onRemove?: () => void;
  removeAccessibilityLabel?: string;
  removeDisabled?: boolean;
}) {
  const colors = useColors();
  if (!onBrowse && !onRemove) return null;

  return (
    <div className="absolute right-3 top-3 z-10 flex flex-row gap-3">
      {onBrowse ? (
        <button
          type="button"
          aria-label={browseAccessibilityLabel ?? 'Replace media'}
          disabled={browseDisabled}
          onClick={(event) => {
            event.stopPropagation();
            onBrowse();
          }}
          className={cn(wizardMediaOverlayIconButtonClass, 'rotate-45')}
        >
          <IonIcon icon={ionIcons['attach-outline']} size={22} color={colors.ink} />
        </button>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          aria-label={removeAccessibilityLabel ?? 'Remove'}
          disabled={removeDisabled}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className={wizardMediaOverlayIconButtonClass}
        >
          <IonIcon icon={ionIcons.close} size={22} color={colors.ink} />
        </button>
      ) : null}
    </div>
  );
}

export function WizardPhotoPreview({
  uri,
  alt,
  onRemove,
  removeDisabled,
  onBrowse,
  browseDisabled,
}: {
  uri: string;
  alt: string;
  onRemove?: () => void;
  removeDisabled?: boolean;
  onBrowse?: () => void;
  browseDisabled?: boolean;
}) {
  const [viewerOpen, setViewerOpen] = useState(false);

  return (
    <>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-surface">
        <img
          src={uri}
          alt={alt}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
        <button
          type="button"
          aria-label={`View ${alt}`}
          className="absolute inset-0 z-[2] active:opacity-95"
          onClick={() => setViewerOpen(true)}
        />
        <WizardMediaOverlayActions
          onBrowse={onBrowse}
          browseAccessibilityLabel="Replace photo"
          browseDisabled={browseDisabled}
          onRemove={onRemove}
          removeAccessibilityLabel="Remove photo"
          removeDisabled={removeDisabled}
        />
      </div>
      {viewerOpen ? (
        <MediaViewer
          items={[
            {
              path: '',
              kind: 'photo',
              uri,
              accessibilityLabel: alt,
            },
          ]}
          initialIndex={0}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
    </>
  );
}

export function isLocalAttachmentUri(uri: string) {
  return uri.startsWith('blob:') || uri.startsWith('data:');
}

export function WizardPostMediaPlaceholder({
  onBrowse,
  disabled,
}: {
  onBrowse: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();

  return (
    <button
      type="button"
      aria-label="Add photo or video"
      disabled={disabled}
      onClick={onBrowse}
      className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl bg-surface active:opacity-90 disabled:opacity-50"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-active/15">
        <IonIcon icon={ionIcons['images-outline']} size={24} color={colors.active} />
      </span>
    </button>
  );
}