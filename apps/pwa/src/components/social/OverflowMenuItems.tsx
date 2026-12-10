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
}: {
  actions: OverflowMenuAction[];
  onAction: (action: OverflowMenuAction) => void;
  className?: string;
}) {
  const colors = useColors();

  return (
    <div
      role="menu"
      className={cn(
        'w-max max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-hairline bg-elevated py-0.5 shadow-raised',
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
              'flex w-full items-center gap-2.5 py-2 pl-3 pr-3 text-left text-sm font-medium active:bg-surface',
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