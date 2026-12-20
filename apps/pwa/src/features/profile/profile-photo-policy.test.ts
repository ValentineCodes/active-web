import { describe, expect, it } from 'vitest';

import {
  assertLiveCameraProfilePhotoSource,
  canSatisfyProfilePhotoRequirement,
  hasProfilePhotoReady,
} from '@/features/profile/profile-photo-policy';

describe('profile photo policy', () => {
  it('accepts camera and gallery sources', () => {
    expect(canSatisfyProfilePhotoRequirement('live_camera')).toBe(true);
    expect(canSatisfyProfilePhotoRequirement('gallery_file')).toBe(true);
    expect(() => assertLiveCameraProfilePhotoSource('gallery_file')).not.toThrow();
  });

  it('requires avatar_path', () => {
    expect(hasProfilePhotoReady({ avatar_path: 'uid/avatar.jpg' })).toBe(true);
    expect(hasProfilePhotoReady({ avatar_path: '  ' })).toBe(false);
    expect(hasProfilePhotoReady({ avatar_path: null })).toBe(false);
  });
});