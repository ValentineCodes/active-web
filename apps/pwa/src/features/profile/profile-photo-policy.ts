/**
 * Profile avatar for messaging/responding: `avatar_path` set via confirm_avatar_capture
 * (camera) or confirm_avatar_library (file picker).
 */
export type ProfilePhotoCaptureSource = 'live_camera' | 'gallery_file';

export function canSatisfyProfilePhotoRequirement(_source: ProfilePhotoCaptureSource): boolean {
  return true;
}

export function assertLiveCameraProfilePhotoSource(_source: ProfilePhotoCaptureSource): void {
  // Live-only enforcement disabled; gallery and camera both qualify after confirm_* RPC.
}

export function hasProfilePhotoReady(
  profile: Pick<ProfileRowLike, 'avatar_path'> | null | undefined,
): boolean {
  const path = profile?.avatar_path?.trim();
  return Boolean(path);
}

type ProfileRowLike = {
  avatar_path: string | null;
};