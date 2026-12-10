'use client';

import { useMemo, type ReactNode } from 'react';
import { Toaster } from 'sonner';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { zIndex } from '@/design-system/layout';

type ToastVisualVariant = 'success' | 'error' | 'warning' | 'info';

/**
 * Icon badge colors — same mapping as legacy `ToastProvider` (`iconBackground` / `iconColor`).
 * Uses `@theme` tokens (`tokens.css` / `palette.ts`): green active, red danger, amber warning, blue info.
 */
const toastIconStyles: Record<ToastVisualVariant, { glyph: IonIconName; badge: string }> = {
  success: { glyph: 'checkmark-circle', badge: 'bg-active-soft text-active' },
  error: { glyph: 'close', badge: 'bg-danger-soft text-danger' },
  warning: { glyph: 'alert-circle', badge: 'bg-warning-soft text-warning' },
  info: { glyph: 'information-circle-outline', badge: 'bg-info-soft text-info' },
};

function AppToastIcon({ variant }: { variant: ToastVisualVariant }) {
  const { glyph, badge } = toastIconStyles[variant];

  return (
    <span
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
        badge,
      )}
      aria-hidden
    >
      <IonIcon icon={ionIcons[glyph]} size={20} color="currentColor" />
    </span>
  );
}

const appToastIcons: Record<string, ReactNode> = {
  success: <AppToastIcon variant="success" />,
  error: <AppToastIcon variant="error" />,
  warning: <AppToastIcon variant="warning" />,
  info: <AppToastIcon variant="info" />,
};

/** Sonner host — top placement, Ionicons, and tokens aligned with legacy ToastProvider. */
export function AppToaster() {
  const icons = useMemo(() => appToastIcons, []);

  return (
    <Toaster
      position="top-center"
      duration={3500}
      closeButton={false}
      richColors={false}
      icons={icons}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-11/12 max-w-lg items-center gap-3 rounded-2xl border border-hairline bg-elevated px-4 py-3.5 shadow-card',
          title: 'text-base font-semibold leading-5 text-ink',
          description: 'text-sm leading-5 text-subtle',
          content: 'flex flex-col gap-0.5',
          // Sonner's styled toasts force 16×16 on [data-icon]; keep our 36px badges.
          icon: 'shrink-0 !h-auto !w-auto',
        },
      }}
      style={{ zIndex: zIndex.toast }}
      offset={{
        top: 'max(0.5rem, env(safe-area-inset-top))',
      }}
    />
  );
}