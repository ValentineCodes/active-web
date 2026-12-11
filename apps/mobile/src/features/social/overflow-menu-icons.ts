import type { Ionicons } from '@expo/vector-icons';

export function overflowIconForMenuLabel(
  label: string,
): keyof typeof Ionicons.glyphMap {
  const lower = label.toLowerCase();
  if (lower.includes('share')) return 'share-outline';
  if (lower.includes('report')) return 'flag-outline';
  if (lower.includes('block')) return 'person-remove-outline';
  if (lower.includes('edit')) return 'create-outline';
  if (lower.includes('cancel')) return 'close-circle-outline';
  return 'ellipsis-horizontal';
}