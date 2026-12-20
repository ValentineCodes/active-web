import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase/client';

import { AVATAR_BUCKET, readUriBytes, uploadPrivateObject } from './storage';

export type ProfilePhotoCaptureOutcome =
  | { kind: 'saved' }
  | { kind: 'cancelled' }
  | { kind: 'permission_denied'; canAskAgain: boolean };

export type ProfilePhotoPickOutcome =
  | { kind: 'picked'; uri: string; bytes: Uint8Array }
  | { kind: 'cancelled' }
  | { kind: 'permission_denied'; canAskAgain: boolean };

let pickInFlight: Promise<ProfilePhotoPickOutcome> | null = null;

export async function getProfilePhotoCameraPermission(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  const permission = await ImagePicker.getCameraPermissionsAsync();
  return {
    granted: permission.granted,
    canAskAgain: permission.canAskAgain,
  };
}

/**
 * Camera pick only — defers storage upload until the caller saves the profile.
 */
export async function pickProfilePhotoFromCamera(): Promise<ProfilePhotoPickOutcome> {
  if (pickInFlight) {
    return pickInFlight;
  }

  pickInFlight = (async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      return { kind: 'permission_denied', canAskAgain: permission.canAskAgain };
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      cameraType: ImagePicker.CameraType.front,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (result.canceled) {
      return { kind: 'cancelled' };
    }

    const [asset] = result.assets;
    if (!asset?.uri) {
      throw new Error('The photo could not be read.');
    }

    const bytes = await readUriBytes(asset.uri);
    return { kind: 'picked', uri: asset.uri, bytes };
  })();

  try {
    return await pickInFlight;
  } finally {
    pickInFlight = null;
  }
}

export async function uploadProfilePhotoBytes(
  userId: string,
  bytes: Uint8Array,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const path = `${userId}/avatar.jpg`;
  await uploadPrivateObject(AVATAR_BUCKET, path, bytes, 'image/jpeg', onProgress);

  const { error } = await supabase.rpc('confirm_avatar_capture', { p_storage_path: path });
  if (error) throw error;
}

export async function pickProfilePhotoFromLibrary(): Promise<ProfilePhotoPickOutcome> {
  if (pickInFlight) {
    return pickInFlight;
  }

  pickInFlight = (async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return { kind: 'permission_denied', canAskAgain: permission.canAskAgain };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (result.canceled) {
      return { kind: 'cancelled' };
    }

    const [asset] = result.assets;
    if (!asset?.uri) {
      throw new Error('The photo could not be read.');
    }

    const bytes = await readUriBytes(asset.uri);
    return { kind: 'picked', uri: asset.uri, bytes };
  })();

  try {
    return await pickInFlight;
  } finally {
    pickInFlight = null;
  }
}

export async function uploadProfilePhotoFromLibrary(
  userId: string,
  bytes: Uint8Array,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const path = `${userId}/avatar.jpg`;
  await uploadPrivateObject(AVATAR_BUCKET, path, bytes, 'image/jpeg', onProgress);

  const { error } = await supabase.rpc('confirm_avatar_library', { p_storage_path: path });
  if (error) throw error;
}

/**
 * Single in-flight capture for the app — avoids duplicate camera prompts when several
 * surfaces check eligibility at once.
 */
async function pickProfilePhotoSource(): Promise<'camera' | 'library' | null> {
  const { ActionSheetIOS, Alert, Platform } = await import('react-native');

  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Cancel', 'Take photo', 'Choose from library'],
          cancelButtonIndex: 0,
        },
        (index) => {
          if (index === 1) resolve('camera');
          else if (index === 2) resolve('library');
          else resolve(null);
        },
      );
      return;
    }

    Alert.alert('Profile photo', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      { text: 'Take photo', onPress: () => resolve('camera') },
      { text: 'Choose from library', onPress: () => resolve('library') },
    ]);
  });
}

export async function captureProfilePhotoInApp(
  userId: string,
  onProgress?: (fraction: number) => void,
): Promise<ProfilePhotoCaptureOutcome> {
  const source = await pickProfilePhotoSource();
  if (!source) {
    return { kind: 'cancelled' };
  }

  const picked =
    source === 'camera'
      ? await pickProfilePhotoFromCamera()
      : await pickProfilePhotoFromLibrary();
  if (picked.kind === 'cancelled') {
    return { kind: 'cancelled' };
  }
  if (picked.kind === 'permission_denied') {
    return { kind: 'permission_denied', canAskAgain: picked.canAskAgain };
  }

  if (source === 'camera') {
    await uploadProfilePhotoBytes(userId, picked.bytes, onProgress);
  } else {
    await uploadProfilePhotoFromLibrary(userId, picked.bytes, onProgress);
  }
  return { kind: 'saved' };
}