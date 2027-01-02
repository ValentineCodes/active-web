'use client';

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { useColors } from '@/theme/ThemeProvider';

/** Confirmation laid out like the sign-out prompt. */
export function ConfirmSheet({
  open,
  icon,
  title,
  cancelLabel,
  confirmLabel,
  loading = false,
  confirmDisabled = false,
  hideConfirm = false,
  errorMessage = null,
  tone = 'danger',
  onClose,
  onConfirm,
  children,
}: {
  open: boolean;
  icon: keyof typeof ionIcons;
  title: string;
  cancelLabel: string;
  confirmLabel: string;
  loading?: boolean;
  confirmDisabled?: boolean;
  hideConfirm?: boolean;
  errorMessage?: string | null;
  tone?: 'danger' | 'active';
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const colors = useColors();

  return (
    <VaulSheet
      open={open}
      onClose={onClose}
      dismissible={!loading}
      elevated
      className="mx-0 max-w-none rounded-t-3xl"
      footer={
        <div className="flex flex-row gap-2">
          <Button label={cancelLabel} variant="ghost" className="flex-1" disabled={loading} onClick={onClose} />
          {!hideConfirm ? (
            <Button
              label={confirmLabel}
              variant={tone}
              className="flex-1"
              loading={loading}
              disabled={loading || confirmDisabled}
              onClick={onConfirm}
            />
          ) : null}
        </div>
      }
    >
      <div className="flex flex-row items-start gap-3" role="alertdialog" aria-label={title}>
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${tone === 'danger' ? 'bg-danger-soft' : 'bg-active-soft'}`}>
          <IonIcon icon={ionIcons[icon]} size={22} color={colors[tone]} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <div className="mt-1 flex flex-col gap-2 text-sm leading-5 text-muted">{children}</div>
          {errorMessage ? (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </div>
    </VaulSheet>
  );
}
