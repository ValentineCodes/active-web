import {
  cameraEnvironmentErrorMessage,
  evaluateCameraEnvironment,
} from '@/features/profile/camera-environment';

import { REQUEST_POST_VIDEO } from '@/config/index';

export function canUseLivePostVideoRecorder(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function pickLivePostVideoRecorderMimeType(): string {
  if (MediaRecorder.isTypeSupported('video/mp4')) return 'video/mp4';
  if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) return 'video/webm;codecs=vp9';
  if (MediaRecorder.isTypeSupported('video/webm')) return 'video/webm';
  return 'video/webm';
}

export async function openEnvironmentCameraStream(): Promise<MediaStream> {
  const env = evaluateCameraEnvironment(
    typeof navigator.mediaDevices?.getUserMedia === 'function',
    window.isSecureContext,
  );
  if (!env.ok) {
    throw new Error(cameraEnvironmentErrorMessage(env));
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: true,
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new Error(
        'Camera access was denied. Allow camera permission in your browser settings, then try again.',
      );
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new Error('No camera was found on this device.');
    }
    throw error instanceof Error ? error : new Error('Could not open the camera.');
  }
}

export function clampRecordedPostVideoDurationMs(elapsedMs: number): number {
  return Math.min(REQUEST_POST_VIDEO.maxDurationMs, Math.max(1, Math.round(elapsedMs)));
}