'use client';

import type { ReactNode } from 'react';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';

/** Confirmation for actions that move money or change someone's rights. */
export function ProjectConfirmSheet({
  open,
  title,
  confirmLabel,
  pending,
  danger = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  pending: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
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
