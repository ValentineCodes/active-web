'use client';

import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/Badge';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

const actionToneClass = {
  ink: 'text-ink',
  active: 'text-active',
  danger: 'text-danger',
} as const;

/** Profile list card for a saved bank account or place. */
export function SavedItemCard({
  icon,
  title,
  emphasis,
  subtitle,
  isDefault = false,
  note,
  mapHref,
  actions = [],
  children,
}: {
  icon: IonIconName;
  title: string;
  /** Prominent second line, such as a masked account number. */
  emphasis?: string;
  subtitle?: string;
  isDefault?: boolean;
  note?: string;
  /** Opens this place in Maps. Rendered at the far right, as in a shared-location chat message. */
  mapHref?: string;
  actions?: {
    label: string;
    onClick: () => void;
    tone?: keyof typeof actionToneClass;
    disabled?: boolean;
  }[];
  /** Replaces the summary, for example while renaming a place. */
  children?: ReactNode;
}) {
  const colors = useColors();
  const nameOnly = !emphasis && !subtitle && !note;

  return (
    <article className="overflow-hidden rounded-2xl border border-hairline bg-elevated shadow-card">
      <div className="p-4">
        {children ?? (
          <div className={cn('flex gap-3', nameOnly ? 'items-center' : 'items-start')}>
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft"
              aria-hidden
            >
              <IonIcon icon={ionIcons[icon]} size={22} color={colors.brand} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 flex-1 text-base font-semibold text-ink">{title}</p>
                {isDefault ? (
                  <span className="shrink-0">
                    <Badge label="Default" tone="active" dot={false} nowrap />
                  </span>
                ) : null}
              </div>
              {emphasis ? (
                <p className="mt-1 text-base font-semibold tabular-nums tracking-wide text-ink">{emphasis}</p>
              ) : null}
              {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
              {note ? <p className="mt-2 text-sm leading-5 text-muted">{note}</p> : null}
            </div>
            {mapHref ? (
              <a
                href={mapHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open in Maps"
                className="flex h-10 w-10 shrink-0 items-center justify-center self-center active:opacity-70"
              >
                <IonIcon icon={ionIcons['navigate-outline']} size={20} color={colors.active} />
              </a>
            ) : null}
          </div>
        )}
      </div>
      {actions.length > 0 ? (
        <div className="flex border-t border-hairline">
          {actions.map((action, index) => (
            <div key={action.label} className="flex min-w-0 flex-1">
              {index > 0 ? <span className="w-px self-stretch bg-hairline" aria-hidden /> : null}
              <button
                type="button"
                onClick={action.onClick}
                disabled={action.disabled}
                className={cn(
                  'min-w-0 flex-1 px-2 py-3 text-center text-sm font-semibold active:bg-surface disabled:opacity-50',
                  actionToneClass[action.tone ?? 'ink'],
                )}
              >
                {action.label}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
