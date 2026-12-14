import { AuthError, requireUser } from '../_shared/auth.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts';
import { getServiceSupabase } from '../_shared/supabase-service.ts';

const REQUEST_MEDIA_BUCKET = 'request-media';
const GIST_FEED_VIDEO_MAX_SECONDS = 10;

type ProcessBody = {
  draft_key?: string;
  source_path?: string;
  source_mime?: string;
};

function extensionForMime(mime: string): string {
  const normalized = mime.split(';')[0]?.trim().toLowerCase() ?? '';
  if (normalized === 'video/mp4') return 'mp4';
  if (normalized === 'video/webm') return 'webm';
  if (normalized === 'video/quicktime') return 'mov';
  return 'mp4';
}

async function runFfmpeg(args: string[]): Promise<void> {
  const command = new Deno.Command('ffmpeg', {
    args,
    stdout: 'piped',
    stderr: 'piped',
  });
  const { code, stderr } = await command.output();
  if (code !== 0) {
    const detail = new TextDecoder().decode(stderr).slice(-500);
    throw new Error(detail || 'ffmpeg failed');
  }
}

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405);
  }

  try {
    const user = await requireUser(req);
    const body = (await req.json()) as ProcessBody;
    const draftKey = body.draft_key?.trim();
    const sourcePath = body.source_path?.trim();
    const sourceMime = body.source_mime?.trim() || 'video/mp4';

    if (!draftKey || !sourcePath) {
      return errorResponse('draft_key and source_path are required', 400);
    }

    const prefix = `${user.id}/gists/${draftKey}/`;
    if (!sourcePath.startsWith(prefix)) {
      return errorResponse('source_path must be under your gist draft folder', 403);
    }

    const supabase = getServiceSupabase();
    const { data: sourceFile, error: downloadError } = await supabase.storage
      .from(REQUEST_MEDIA_BUCKET)
      .download(sourcePath);
    if (downloadError || !sourceFile) {
      return errorResponse('Could not read uploaded video', 400);
    }

    const sourceBytes = new Uint8Array(await sourceFile.arrayBuffer());
    const tempDir = await Deno.makeTempDir({ prefix: 'gist-video-' });
    const inputPath = `${tempDir}/source.in`;
    const outputPath = `${tempDir}/feed.mp4`;
    const posterPath = `${tempDir}/poster.jpg`;

    try {
      await Deno.writeFile(inputPath, sourceBytes);

      await runFfmpeg([
      '-y',
      '-i',
      inputPath,
      '-t',
      String(GIST_FEED_VIDEO_MAX_SECONDS),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '28',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      outputPath,
    ]);

    await runFfmpeg(['-y', '-i', outputPath, '-ss', '00:00:00', '-vframes', '1', posterPath]);

    const videoBytes = await Deno.readFile(outputPath);
    const posterBytes = await Deno.readFile(posterPath);

    const videoPath = `${prefix}video.mp4`;
    const posterStoragePath = `${prefix}video-poster.jpg`;

    const { error: videoUploadError } = await supabase.storage
      .from(REQUEST_MEDIA_BUCKET)
      .upload(videoPath, videoBytes, {
        contentType: 'video/mp4',
        upsert: true,
      });
    if (videoUploadError) {
      return errorResponse('Could not store trimmed video', 500);
    }

    const { error: posterUploadError } = await supabase.storage
      .from(REQUEST_MEDIA_BUCKET)
      .upload(posterStoragePath, posterBytes, {
        contentType: 'image/jpeg',
        upsert: true,
      });
    if (posterUploadError) {
      return errorResponse('Could not store video poster', 500);
    }

    void supabase.storage.from(REQUEST_MEDIA_BUCKET).remove([sourcePath]);

    const outExt = extensionForMime(sourceMime);
    return jsonResponse({
      video_path: videoPath,
      video_poster_path: posterStoragePath,
      video_duration_ms: GIST_FEED_VIDEO_MAX_SECONDS * 1000,
      source_extension: outExt,
    });
  } finally {
    try {
      await Deno.remove(tempDir, { recursive: true });
    } catch {
      // best-effort temp cleanup
    }
  }
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse(error.message, error.status);
    }
    const message = error instanceof Error ? error.message : 'Video processing failed';
    if (message.includes('ffmpeg') || message.includes('No such file')) {
      return errorResponse(
        'Server video processing is unavailable (ffmpeg). Contact support.',
        503,
      );
    }
    return errorResponse(message, 500);
  }
});