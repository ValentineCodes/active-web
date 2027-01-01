import type { Database } from '@/lib/supabase/database.types';

type ProjectStatus = Database['public']['Enums']['project_status'];

type BadgeTone = 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';

export function myCreatedProjectContributorCountLine(contributorCount: number | undefined): string {
  const count = contributorCount ?? 0;
  if (count <= 0) return 'No contributors yet';
  if (count === 1) return '1 contributor';
  return `${count} contributors`;
}

export function projectDetailBadge(status: ProjectStatus): { label: string; tone: BadgeTone } {
  return status === 'closed'
    ? { label: 'Closed', tone: 'neutral' }
    : { label: 'Open', tone: 'active' };
}
