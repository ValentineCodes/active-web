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
  if (lower.includes('close chat')) return 'lock-closed-outline';
  if (lower.includes('go to request') || lower.includes('go to project')) return 'open-outline';
  return 'ellipsis-horizontal';
}