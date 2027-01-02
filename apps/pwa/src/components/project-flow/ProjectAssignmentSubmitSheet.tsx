'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { mapConversationAttachmentError } from '@/features/requests/conversation-attachment-policy';
import {
  pickConversationMediaFromLibrary,
  recordConversationVideo,
  takeConversationPhoto,
  type ConversationPickedAttachment,
} from '@/features/requests/conversation-media';
import {
  abortProjectAssignmentSubmissionSendSession,
  createProjectAssignmentSubmissionSendSession,
  sendProjectAssignmentSubmission,
  stageProjectAssignmentSubmissionMedia,
  type ProjectAssignmentSubmissionStagedMedia,
} from '@/features/projects/send-project-assignment-submission';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase/client';
import { useColors } from '@/theme/ThemeProvider';
import { videoFirstFrameSrc } from '@/lib/video-first-frame';

const MAX_ATTACHMENTS = 10;
const PREVIEW_SIZE_PX = 88;

function isVisualMedia(item: ProjectAssignmentSubmissionStagedMedia): boolean {
  return item.kindHint === 'image' || item.kindHint === 'video';
}

function MediaKindRow({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: keyof typeof ionIcons;
  onClick: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full flex-row items-center gap-4 rounded-2xl px-1 py-2.5 text-left active:bg-surface disabled:opacity-45"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-active-soft">
        <IonIcon icon={ionIcons[icon]} size={22} color={colors.active} />
      </span>
      <span className="text-base font-semibold text-ink">{label}</span>
    </button>
  );
}

export function ProjectAssignmentSubmitSheet({
  open,
  assignmentId,
  assignmentTitle,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  assignmentId: string;
  assignmentTitle: string;
  onClose: () => void;
  onSubmitted: (result: { submissionId: string; conversationId: string | null }) => void;
}) {
  const colors = useColors();
  const [note, setNote] = useState('');
  const [staged, setStaged] = useState<ProjectAssignmentSubmissionStagedMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [progress, setProgress] = useState(0);
  const sessionRef = useRef(createProjectAssignmentSubmissionSendSession());

  const visualStaged = staged.filter(isVisualMedia);
  const canAddMore = staged.length < MAX_ATTACHMENTS;
  const interactionLocked = busy || capturing;

  useEffect(() => {
    if (!open) {
      setNote('');
      setStaged([]);
      setBusy(false);
      setCapturing(false);
      setProgress(0);
      sessionRef.current = createProjectAssignmentSubmissionSendSession();
      return;
    }
    sessionRef.current = createProjectAssignmentSubmissionSendSession();
    void supabase.rpc('discard_project_assignment_submission_drafts', {
      p_assignment_id: assignmentId,
    });
  }, [open, assignmentId]);

  const addStaged = async (files: ConversationPickedAttachment[], kind: 'image' | 'video') => {
    const next: ProjectAssignmentSubmissionStagedMedia[] = [];
    for (const file of files) {
      next.push(await stageProjectAssignmentSubmissionMedia(file, kind));
    }
    setStaged((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
  };

  const addMedia = async (kind: 'image' | 'video') => {
    if (interactionLocked || staged.length >= MAX_ATTACHMENTS) return;
    setCapturing(true);
    try {
      const picked = kind === 'image' ? await takeConversationPhoto() : await recordConversationVideo();
      if (!picked) return;
      await addStaged([picked], kind);
    } catch (error) {
      toast.error(mapConversationAttachmentError(error));
    } finally {
      setCapturing(false);
    }
  };

  const pickFromLibrary = async () => {
    if (interactionLocked || !canAddMore) return;
    try {
      const files = await pickConversationMediaFromLibrary(MAX_ATTACHMENTS - staged.length);
      for (const file of files) {
        await addStaged([file], file.mimeType?.startsWith('video/') ? 'video' : 'image');
      }
    } catch (error) {
      toast.error(mapConversationAttachmentError(error));
    }
  };

  const removeAt = (index: number) => {
    setStaged((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const dismiss = () => {
    if (interactionLocked) return;
    void abortProjectAssignmentSubmissionSendSession(sessionRef.current).finally(onClose);
  };

  const confirmSend = async () => {
    setBusy(true);
    setProgress(0);
    try {
      const result = await sendProjectAssignmentSubmission({
        assignmentId,
        note: note.trim() || undefined,
        stagedItems: staged,
        session: sessionRef.current,
        onUploadProgress: setProgress,
      });
      sessionRef.current = result.session;
      toast.success('Submitted');
      onSubmitted({
        submissionId: result.submissionId,
        conversationId: result.session.conversationId,
      });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not submit');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VaulSheet
      open={open}
      onClose={dismiss}
      elevated
      tall
      dismissible={!interactionLocked}
      contentClassName="pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold tracking-tight text-ink">Submit work</h2>
          <p className="text-base font-semibold text-ink">{assignmentTitle}</p>
          <p className="text-sm leading-relaxed text-muted">
            Share what you completed with the project team in group chat. A note and photos are
            optional.
          </p>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-subtle">Note</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={4}
            maxLength={2000}
            disabled={busy}
            placeholder="What you completed…"
            className="min-h-[100px] resize-y rounded-2xl bg-surface px-4 py-3 text-base text-ink outline-none placeholder:text-subtle"
          />
        </label>

        <div className="flex flex-col gap-3">
          <div className="flex flex-row items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-subtle">Photos &amp; video</span>
            {canAddMore ? (
              <span className="text-xs text-muted">
                {staged.length}/{MAX_ATTACHMENTS}
              </span>
            ) : null}
          </div>

          {visualStaged.length > 0 ? (
            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {staged.map((item, index) => {
                if (!isVisualMedia(item)) return null;
                return (
                  <div
                    key={`${item.prepared.fileName}-${index}`}
                    className="relative shrink-0 overflow-hidden rounded-2xl bg-black"
                    style={{ width: PREVIEW_SIZE_PX, height: PREVIEW_SIZE_PX }}
                  >
                    {item.kindHint === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.localFile.uri}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <video
                        src={videoFirstFrameSrc(item.localFile.uri)}
                        preload="metadata"
                        className="h-full w-full object-cover"
                        muted
                        playsInline
                      />
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Remove attachment"
                      onClick={() => removeAt(index)}
                      className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-canvas/95 shadow-sm active:opacity-80"
                    >
                      <IonIcon icon={ionIcons['close']} size={16} color={colors.ink} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {capturing ? (
            <p className="py-3 text-center text-sm text-muted">Opening camera…</p>
          ) : canAddMore ? (
            <div className="flex flex-col gap-0.5 rounded-2xl border border-hairline bg-surface px-2 py-1">
              <MediaKindRow
                icon="camera-outline"
                label="Take photo"
                disabled={interactionLocked}
                onClick={() => void addMedia('image')}
              />
              <MediaKindRow
                icon="videocam-outline"
                label="Record video"
                disabled={interactionLocked}
                onClick={() => void addMedia('video')}
              />
              <MediaKindRow
                icon="images-outline"
                label="Choose from library"
                disabled={interactionLocked}
                onClick={() => void pickFromLibrary()}
              />
            </div>
          ) : (
            <p className="text-sm text-muted">Attachment limit reached.</p>
          )}
        </div>

        {busy && staged.length > 0 ? (
          <div className="flex flex-col gap-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface">
              <div
                className="h-full rounded-full bg-active transition-[width] duration-150"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <p className="text-center text-sm text-muted">
              Uploading… {Math.round(progress * 100)}%
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 pt-1">
          <Button
            label={busy ? 'Submitting…' : 'Submit for approval'}
            variant="active"
            size="lg"
            corner="2xl"
            loading={busy}
            disabled={interactionLocked}
            onClick={() => void confirmSend()}
          />
          <Button
            label="Cancel"
            variant="ghost"
            disabled={interactionLocked}
            onClick={dismiss}
          />
        </div>
      </div>
    </VaulSheet>
  );
}