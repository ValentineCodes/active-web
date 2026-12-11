import * as ImagePicker from 'expo-image-picker';

import {
  contentTypeForAsset,
  extensionForMime,
  readUriBytes,
  uploadPrivateObject,
} from '@/features/profile/storage';
import { REQUEST_POST_VIDEO } from '@/config';
import {
  assertPostVideoByteSize,
  assertPostVideoDurationMs,
  assertPostVideoMime,
  mapPostVideoError,
} from '@/features/requests/request-post-video-policy';
import { REQUEST_MEDIA_BUCKET } from '@/features/requests/request-media';

export type RequestPostVideoAsset = {
  uri: string;
  mimeType?: string | null;
  durationMs: number;
  posterUri?: string | null;
};

export type UploadedRequestPostVideo = {
  videoPath: string;
  posterPath: string | null;
  durationMs: number;
};

function durationMsFromAsset(asset: ImagePicker.ImagePickerAsset): number {
  const raw = asset.duration;
  if (raw == null || !Number.isFinite(raw)) return 0;
  return raw > 1000 ? Math.round(raw) : Math.round(raw * 1000);
}

async function fromPickerAsset(asset: ImagePicker.ImagePickerAsset): Promise<RequestPostVideoAsset> {
  const durationMs = durationMsFromAsset(asset);
  assertPostVideoDurationMs(durationMs);
  const mimeType = asset.mimeType ?? 'video/mp4';
  assertPostVideoMime(mimeType);
  const bytes = await readUriBytes(asset.uri);
  assertPostVideoByteSize(bytes.byteLength);

  return {
    uri: asset.uri,
    mimeType,
    durationMs,
    posterUri: null,
  };
}

export async function recordRequestPostVideo(): Promise<RequestPostVideoAsset | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Camera access is needed to record a video.');
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['videos'],
    videoMaxDuration: 10,
  });
  if (result.canceled || !result.assets[0]) return null;
  return fromPickerAsset(result.assets[0]);
}

export async function chooseRequestPostVideoFromLibrary(): Promise<RequestPostVideoAsset | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library access is needed to choose a video.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsMultipleSelection: false,
    videoMaxDuration: 10,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled || !result.assets[0]) return null;
  return fromPickerAsset(result.assets[0]);
}

export async function pickRequestPostVideo(
  source: 'camera' | 'library',
): Promise<RequestPostVideoAsset | null> {
  try {
    return source === 'camera'
      ? await recordRequestPostVideo()
      : await chooseRequestPostVideoFromLibrary();
  } catch (error) {
    throw new Error(mapPostVideoError(error));
  }
}

export async function uploadRequestPostVideo(
  userId: string,
  asset: RequestPostVideoAsset,
): Promise<UploadedRequestPostVideo> {
  assertPostVideoDurationMs(asset.durationMs);
  const contentType = assertPostVideoMime(
    contentTypeForAsset({ uri: asset.uri, mimeType: asset.mimeType }, 'video'),
  );
  const extension = extensionForMime(contentType);
  const draftKey = `${Date.now()}`;
  const videoPath = `${userId}/drafts/${draftKey}/video.${extension}`;

  const videoBytes = await readUriBytes(asset.uri);
  assertPostVideoByteSize(videoBytes.byteLength);
  await uploadPrivateObject(REQUEST_MEDIA_BUCKET, videoPath, videoBytes, contentType);

  let posterPath: string | null = null;
  if (asset.posterUri) {
    try {
      const posterBytes = await readUriBytes(asset.posterUri);
      posterPath = `${userId}/drafts/${draftKey}/video-poster.jpg`;
      await uploadPrivateObject(REQUEST_MEDIA_BUCKET, posterPath, posterBytes, 'image/jpeg');
    } catch {
      posterPath = null;
    }
  }

  return {
    videoPath,
    posterPath,
    durationMs: Math.round(asset.durationMs),
  };
}