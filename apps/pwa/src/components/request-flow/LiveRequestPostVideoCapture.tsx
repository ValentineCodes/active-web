'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { InlineError } from '@/components/ui/StateView';
import { REQUEST_POST_VIDEO } from '@/config/index';
import {
  clampRecordedPostVideoDurationMs,
  openEnvironmentCameraStream,
  pickLivePostVideoRecorderMimeType,
} from '@/features/requests/capture-live-request-post-video';
import {
  buildRequestPostVideoAssetFromFile,
  type RequestPostVideoAsset,
} from '@/features/requests/request-post-video';
import { mapPostVideoError } from '@/features/requests/request-post-video-policy';

type Props = {
  onClose: () => void;
  onCaptured: (asset: RequestPostVideoAsset) => void;
};

export function LiveRequestPostVideoCapture({ onClose, onCaptured }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const stream = await openEnvironmentCameraStream();
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not open the camera.');
      }
    })();

    return () => {
      cancelled = true;
      if (stopTimerRef.current != null) window.clearTimeout(stopTimerRef.current);
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!recording) {
      setElapsedMs(0);
      return;
    }
    const tick = window.setInterval(() => {
      if (startedAtRef.current == null) return;
      setElapsedMs(Date.now() - startedAtRef.current);
    }, 200);
    return () => window.clearInterval(tick);
  }, [recording]);

  const finishRecording = async (mimeType: string) => {
    const startedAt = startedAtRef.current ?? Date.now();
    const durationMs = clampRecordedPostVideoDurationMs(Date.now() - startedAt);
    const blob = new Blob(chunksRef.current, { type: mimeType });
    const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const file = new File([blob], `clip.${extension}`, { type: mimeType.split(';')[0] });
    setProcessing(true);
    setError(null);
    try {
      const asset = await buildRequestPostVideoAssetFromFile(file, { durationMsFallback: durationMs });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      onCaptured(asset);
    } catch (err) {
      setError(mapPostVideoError(err));
      setProcessing(false);
      setRecording(false);
    }
  };

  const handleStart = () => {
    const stream = streamRef.current;
    if (!stream || recording || processing) return;
    setError(null);
    chunksRef.current = [];
    const mimeType = pickLivePostVideoRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType });
    } catch {
      setError('This browser cannot record video here. Try choosing a video from your library.');
      return;
    }
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      setError('Could not record video.');
      setRecording(false);
    };
    recorder.onstop = () => {
      void finishRecording(mimeType);
    };
    recorder.start(250);
    setRecording(true);
    stopTimerRef.current = window.setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, REQUEST_POST_VIDEO.maxDurationMs);
  };

  const handleStop = () => {
    if (stopTimerRef.current != null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== 'recording') return;
    recorder.stop();
    setRecording(false);
  };

  const secondsLeft = Math.max(0, Math.ceil((REQUEST_POST_VIDEO.maxDurationMs - elapsedMs) / 1000));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas">
      <div className="border-b border-hairline px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <h2 className="text-base font-semibold text-ink">Record post video</h2>
        <p className="mt-1 text-sm text-muted">Up to 10 seconds. Tap stop when you are done.</p>
      </div>

      <div className="relative flex flex-1 items-center justify-center bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className="max-h-full max-w-full object-contain"
          aria-label="Camera preview"
        />
        {recording ? (
          <p className="absolute top-4 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white">
            {secondsLeft}s left
          </p>
        ) : null}
        {!ready && !error ? (
          <p className="absolute text-sm text-on-brand">Starting camera…</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-hairline px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {error ? <InlineError message={error} /> : null}
        {recording ? (
          <Button label="Stop recording" onClick={handleStop} disabled={processing} />
        ) : (
          <Button
            label="Start recording"
            onClick={handleStart}
            disabled={!ready || processing}
            loading={processing}
          />
        )}
        <Button label="Cancel" variant="secondary" onClick={onClose} disabled={processing || recording} />
      </div>
    </div>
  );
}