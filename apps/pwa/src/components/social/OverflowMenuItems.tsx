'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function OverflowMenuItems({
  actions,
  onAction,
  className,
  comfortable,
}: {
  actions: OverflowMenuAction[];
  onAction: (action: OverflowMenuAction) => void;
  className?: string;
  /** Roomier padding for profile and similar header menus. */
  comfortable?: boolean;
}) {
  const colors = useColors();

  return (
    <div
      role="menu"
      className={cn(
        'w-max max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-hairline bg-elevated shadow-raised',
        comfortable ? 'py-2' : 'py-0.5',
        className,
      )}
    >
      {actions.map((action) => {
        const iconColor = action.destructive ? colors.danger : colors.ink;
        return (
          <button
            key={action.label}
            type="button"
            role="menuitem"
            className={cn(
              'flex w-full items-center text-left text-sm font-medium active:bg-surface',
              comfortable ? 'gap-3 py-3.5 pl-4 pr-4' : 'gap-2.5 py-2 pl-3 pr-3',
              action.destructive ? 'text-danger' : 'text-ink',
            )}
            onClick={() => onAction(action)}
          >
            <IonIcon icon={ionIcons[action.icon]} size={20} color={iconColor} />
            <span className="whitespace-nowrap">{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}