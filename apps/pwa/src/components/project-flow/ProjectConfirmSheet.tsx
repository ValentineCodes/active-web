'use client';

import type { ReactNode } from 'react';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';

/** Confirmation for actions that move money or change someone's rights. */
export function ProjectConfirmSheet({
  open,
  title,
  confirmLabel,
  pending,
  danger = false,
  buttonRow = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  pending: boolean;
  danger?: boolean;
  /** Draggable sheet with both buttons side by side, like the sign-out prompt. */
  buttonRow?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  if (buttonRow) {
    return (
      <VaulSheet
        open={open}
        onClose={onClose}
        dismissible={!pending}
        elevated
        keyboardAwareFooter
        footer={
          <div className="flex flex-row gap-2">
            <Button label="Not now" variant="ghost" className="flex-1" disabled={pending} onClick={onClose} />
            <Button
              label={confirmLabel}
              variant={danger ? 'danger' : 'active'}
              className="flex-1"
              loading={pending}
              onClick={onConfirm}
            />
          </div>
        }
      >
        <h2 className="mb-3 text-lg font-bold text-ink">{title}</h2>
        <div className="flex flex-col gap-3 text-base leading-relaxed text-ink">{children}</div>
      </VaulSheet>
    );
  }

  return (
    <BottomSheet
      open={open}
      title={title}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <div className="flex flex-col gap-2">
          <Button
            label={confirmLabel}
            variant={danger ? 'danger' : 'active'}
            size="lg"
            corner="2xl"
            loading={pending}
            disabled={pending}
            onClick={onConfirm}
          />
          <Button
            label="Not now"
            variant="secondary"
            size="lg"
            corner="2xl"
            disabled={pending}
            onClick={onClose}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-base leading-relaxed text-ink">{children}</div>
    </BottomSheet>
  );
}
