'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export type ProjectWorkMessageKind = 'submission' | 'revision';

export function projectWorkMessageTag(
  metadata: RequestMessage['metadata'],
): { kind: ProjectWorkMessageKind } | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const row = metadata as Record<string, unknown>;
  const kind =
    row.kind === 'project_assignment_submission'
      ? 'submission'
      : row.kind === 'project_revision_request'
        ? 'revision'
        : null;
  return kind ? { kind } : null;
}

/**
 * Pill on a bubble's top-left corner, styled like the Gist reaction pill. It stays in
 * the layout flow, so it cannot spill off screen when the bubble is narrower than it.
 */
export function ProjectWorkMessageTag({ kind }: { kind: ProjectWorkMessageKind }) {
  const colors = useColors();
  const submission = kind === 'submission';

  return (
    <span
      className={cn(
        'relative z-10 -mb-1 ml-3 flex w-fit items-center gap-1 self-start rounded-full',
        'border border-hairline bg-elevated px-2 py-1 text-xs font-semibold shadow-sm',
        submission ? 'text-brand' : 'text-warning',
      )}
    >
      <IonIcon
        icon={ionIcons[submission ? 'checkmark-circle-outline' : 'refresh-outline']}
        size={14}
        color={submission ? colors.brand : colors.warning}
      />
      {submission ? 'Submission' : 'Changes requested'}
    </span>
  );
}
