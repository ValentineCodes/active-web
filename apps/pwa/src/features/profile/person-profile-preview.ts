import type { PersonProfilePreview } from '@/components/profile/PersonProfileSheet';
import type { ProfileRow } from '@/features/profile/types';

export function personProfilePreviewFromProfileRow(row: ProfileRow): PersonProfilePreview {
  return {
    userId: row.id,
    displayName: row.display_name,
    avatarPath: row.avatar_path,
    bio: row.bio,
    ratingAverage: row.rating_average,
    ratingCount: row.rating_count,
    identityVerified: false,
  };
}

export function personProfilePreviewFromMessageSender(input: {
  senderId: string;
  senderDisplayName?: string | null;
  senderAvatarPath?: string | null;
}): PersonProfilePreview {
  return {
    userId: input.senderId,
    displayName: input.senderDisplayName ?? null,
    avatarPath: input.senderAvatarPath ?? null,
    ratingAverage: null,
    ratingCount: null,
  };
}