const PROFILE_PHOTO_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif';

/** System file picker for profile avatar (images only — no video). */
export function pickProfilePhotoFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = PROFILE_PHOTO_ACCEPT;
    input.multiple = false;
    input.style.display = 'none';
    document.body.appendChild(input);

    const cleanup = () => {
      input.removeEventListener('change', onChange);
      input.remove();
    };

    const onChange = () => {
      const file = input.files?.[0] ?? null;
      cleanup();
      resolve(file);
    };

    input.addEventListener('change', onChange, { once: true });
    input.click();
  });
}