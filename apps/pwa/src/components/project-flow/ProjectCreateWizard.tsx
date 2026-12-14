'use client';

import { set } from 'date-fns';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  isLocalAttachmentUri,
  StepFieldError,
  StepTextArea,
  useWizardStepFocus,
  WizardHeader,
  WizardProgress,
  WizardWhenPill,
} from '@/components/create-flow/wizard-chrome';
import { RequestLocationModal } from '@/components/RequestLocationModal';
import { KeyboardStickyFooter } from '@/components/layout/KeyboardStickyFooter';
import {
  savedLocationPosition,
  useMySavedLocations,
  useTouchSavedLocation,
  useUpsertSavedLocation,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import {
  positionErrorMessage,
  readForegroundPermission,
  requestPosition,
  suggestAreaLabel,
  type ForegroundPermission,
  type Position,
} from '@/lib/geolocation';
import { ProjectReviewBeforePostCard } from '@/components/project-flow/ProjectReviewBeforePostCard';
import { ProjectTagPicker } from '@/components/project-flow/ProjectTagPicker';
import { ActiveBarButton } from '@/components/ui/ActiveBarButton';
import { MoneyAmountInput } from '@/components/ui/MoneyAmountInput';
import { Screen } from '@/components/ui/Screen';
import { WizardScreenSkeleton } from '@/components/ui/content-skeletons';
import { InlineError } from '@/components/ui/StateView';
import { CREATE_TITLE_LIMITS, DESCRIPTION_LIMITS, MARKET } from '@/config';
import {
  defaultFutureExpiryDate,
  expirySummaryLabel,
  localDateIso,
  type RequestExpiryMode,
} from '@/features/requests/request-expiry-core';
import {
  chooseRequestPhotoFromLibrary,
  takeRequestPhoto,
  uploadRequestPhoto,
} from '@/features/requests/request-media';
import { LiveRequestPostVideoCapture } from '@/components/request-flow/LiveRequestPostVideoCapture';
import { RequestPostMediaActions } from '@/components/request-flow/RequestPostMediaActions';
import { RequestPostSubmitOverlay } from '@/components/request-flow/RequestPostSubmitOverlay';
import {
  POST_SUBMIT_OVERLAY_IDLE,
  postingPhaseLabel,
  type PostSubmitOverlayModel,
} from '@/features/requests/post-submit-overlay';
import {
  canUseLivePostVideoRecorder,
  chooseRequestPostVideoFromLibrary,
  recordRequestPostVideo,
  uploadRequestPostVideo,
  type RequestPostVideoAsset,
} from '@/features/requests/request-post-video';
import type { RequestTag } from '@/features/requests/tags';
import {
  resolveRequestTagsFromApiLabels,
  useTagCatalogue,
} from '@/features/requests/tags';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import {
  useCreateProject,
  useMyEntitlements,
  useProject,
  useStartPremiumTrial,
  useUpdateProject,
} from '@/features/projects/project-api';
import {
  isProjectEditLockedError,
  showProjectEditLockedToast,
} from '@/features/projects/project-edit-locked';
import type { ReuseProjectSeed } from '@/features/projects/reuse';
import { useUserId } from '@/features/auth/use-user-id';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';
import type { Database } from '@/lib/supabase/database.types';
type FundingVisibility = Database['public']['Enums']['project_funding_visibility'];

const STEP_COUNT = 7;

function titleValidationMessage(title: string): string | null {
  const trimmed = title.trim();
  if (trimmed.length > CREATE_TITLE_LIMITS.max) {
    return `Keep the title under ${CREATE_TITLE_LIMITS.max} characters.`;
  }
  if (trimmed.length < CREATE_TITLE_LIMITS.min) {
    return `Use at least ${CREATE_TITLE_LIMITS.min} characters in the title.`;
  }
  return null;
}

function descriptionValidationMessage(description: string): string | null {
  if (description.length > DESCRIPTION_LIMITS.max) {
    return `Keep the description under ${DESCRIPTION_LIMITS.max} characters.`;
  }
  return null;
}

function parseMajor(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(/[^\d.]/g, ''));
  return Number.isNaN(parsed) ? null : parsed;
}

function fundingValidationMessage(
  budget: string,
  minTarget: string,
  minContribution: string,
): string | null {
  const b = parseMajor(budget);
  const t = parseMajor(minTarget);
  const c = parseMajor(minContribution);
  if (b === null || t === null || c === null) {
    return 'Enter budget, minimum funding target, and minimum contribution.';
  }
  if (b <= 0 || t <= 0 || c <= 0) {
    return 'Amounts must be greater than zero.';
  }
  if (t > b) return 'Minimum target cannot exceed total budget.';
  if (c > t) return 'Minimum contribution cannot exceed minimum target.';
  return null;
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ProjectCreateWizard({
  onClose,
  onSuccess,
  editProjectId,
  reuseSeed,
}: {
  onClose: () => void;
  onSuccess: (href: string) => void;
  editProjectId?: string;
  reuseSeed?: ReuseProjectSeed;
}) {
  const isEdit = Boolean(editProjectId);
  const userId = useUserId();
  const entitlements = useMyEntitlements();
  const startTrial = useStartPremiumTrial();
  const create = useCreateProject();
  const update = useUpdateProject(editProjectId ?? '');
  const existing = useProject(editProjectId);
  const tagsQuery = useTagCatalogue();
  const seededEditRef = useRef(false);
  const seededReuseRef = useRef(false);
  const savedLocations = useMySavedLocations();
  const touchSavedLocation = useTouchSavedLocation();
  const upsertSavedLocation = useUpsertSavedLocation();

  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('');
  const [minTarget, setMinTarget] = useState('');
  const [minContribution, setMinContribution] = useState('');
  const [fundingMode, setFundingMode] = useState<RequestExpiryMode>('today');
  const [fundingDeadlineAt, setFundingDeadlineAt] = useState(defaultFutureExpiryDate());
  const [visibility, setVisibility] = useState<FundingVisibility>('public');
  const [tags, setTags] = useState<RequestTag[]>([]);
  const [attachmentUri, setAttachmentUri] = useState<string | null>(null);
  const [attachmentMimeType, setAttachmentMimeType] = useState<string | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [videoAsset, setVideoAsset] = useState<RequestPostVideoAsset | null>(null);
  const [postSubmitOverlay, setPostSubmitOverlay] =
    useState<PostSubmitOverlayModel>(POST_SUBMIT_OVERLAY_IDLE);
  const [storedVideoCleared, setStoredVideoCleared] = useState(false);
  const [storedAttachmentCleared, setStoredAttachmentCleared] = useState(false);
  const [videoRecorderOpen, setVideoRecorderOpen] = useState(false);
  const [videoLoading, setVideoLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({
    title: null as string | null,
    description: null as string | null,
    funding: null as string | null,
  });
  const [error, setError] = useState<string | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [areaLabel, setAreaLabel] = useState('');
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationModalError, setLocationModalError] = useState<string | null>(null);
  const [foregroundPermission, setForegroundPermission] = useState<ForegroundPermission>('undetermined');
  const [saveLocationForFuture, setSaveLocationForFuture] = useState(true);

  const savedAttachmentUrl = useRequestAttachmentUrl(
    isEdit && !attachmentUri ? existing.data?.attachment_path : null,
  );
  const savedVideoUrl = useRequestAttachmentUrl(
    isEdit && !videoAsset && !storedVideoCleared ? existing.data?.video_path : null,
  );
  const savedVideoPosterUrl = useRequestAttachmentUrl(
    isEdit && !videoAsset && !storedVideoCleared ? existing.data?.video_poster_path : null,
  );

  const abortWizardAndClose = useCallback(() => {
    setPostSubmitOverlay(POST_SUBMIT_OVERLAY_IDLE);
    setVideoRecorderOpen(false);
    setLocationModalOpen(false);
    setLocationModalError(null);
    onClose();
  }, [onClose]);

  const titleInputRef = useRef<HTMLTextAreaElement>(null);
  const budgetInputRef = useRef<HTMLInputElement>(null);

  useWizardStepFocus(step, 0, titleInputRef);
  useWizardStepFocus(step, 2, budgetInputRef, 120);

  useEffect(() => {
    if (!isEdit || !existing.data || seededEditRef.current || !tagsQuery.data) return;
    const row = existing.data;
    seededEditRef.current = true;
    setTitle(row.title ?? '');
    setDescription(row.description ?? '');
    setBudget(String(row.budget_total_kobo / 100));
    setMinTarget(String(row.min_funding_target_kobo / 100));
    setMinContribution(String(row.min_contribution_kobo / 100));
    setVisibility(row.funding_visibility);
    if (row.funding_deadline_at) {
      const deadline = new Date(row.funding_deadline_at);
      setFundingMode('future');
      setFundingDeadlineAt(deadline);
    }
    if (row.latitude != null && row.longitude != null) {
      setPosition({ latitude: row.latitude, longitude: row.longitude });
    }
    if (row.location_label) {
      setAreaLabel(row.location_label);
    }
    const resolvedTags = resolveRequestTagsFromApiLabels(row.tag_slugs ?? [], tagsQuery.data);
    if (resolvedTags.length > 0) {
      setTags(resolvedTags);
    }
  }, [existing.data, isEdit, tagsQuery.data]);

  useEffect(() => {
    if (isEdit || !reuseSeed || seededReuseRef.current || !tagsQuery.data) return;
    seededReuseRef.current = true;
    setTitle(reuseSeed.title);
    setDescription(reuseSeed.description ?? '');
    setBudget(String(reuseSeed.budgetTotalMajor));
    setMinTarget(String(reuseSeed.minFundingTargetMajor));
    setMinContribution(String(reuseSeed.minContributionMajor));
    setVisibility(reuseSeed.fundingVisibility);
    setPosition({ latitude: reuseSeed.latitude, longitude: reuseSeed.longitude });
    setAreaLabel(reuseSeed.locationLabel);
    setFundingMode('today');
    setFundingDeadlineAt(defaultFutureExpiryDate());
    const resolvedTags = resolveRequestTagsFromApiLabels(reuseSeed.tagSlugs, tagsQuery.data);
    if (resolvedTags.length > 0) {
      setTags(resolvedTags);
    }
  }, [isEdit, reuseSeed, tagsQuery.data]);

  const trimmedTitle = title.trim();
  const parsedBudget = parseMajor(budget);
  const parsedMinTarget = parseMajor(minTarget);
  const parsedMinContribution = parseMajor(minContribution);

  const stepValid = [
    trimmedTitle.length >= CREATE_TITLE_LIMITS.min && trimmedTitle.length <= CREATE_TITLE_LIMITS.max,
    description.length <= DESCRIPTION_LIMITS.max,
    fundingValidationMessage(budget, minTarget, minContribution) === null,
    fundingMode === 'today' || fundingDeadlineAt.getTime() > Date.now(),
    true,
    true,
    true,
  ];

  const isLastStep = step === STEP_COUNT - 1;
  const canCreate = entitlements.data?.can_create_projects ?? false;
  const effectiveFundingDeadline =
    fundingMode === 'today' ? defaultFutureExpiryDate() : fundingDeadlineAt;

  const goBack = () => setStep((s) => Math.max(0, s - 1));

  const goNext = () => {
    if (isLastStep) return;
    if (step === 0) {
      const message = titleValidationMessage(title);
      if (message) {
        setFieldErrors((c) => ({ ...c, title: message }));
        return;
      }
      setFieldErrors((c) => ({ ...c, title: null }));
    }
    if (step === 1) {
      const message = descriptionValidationMessage(description);
      if (message) {
        setFieldErrors((c) => ({ ...c, description: message }));
        return;
      }
      setFieldErrors((c) => ({ ...c, description: null }));
    }
    if (step === 2) {
      const message = fundingValidationMessage(budget, minTarget, minContribution);
      if (message) {
        setFieldErrors((c) => ({ ...c, funding: message }));
        return;
      }
      setFieldErrors((c) => ({ ...c, funding: null }));
    }
    setStep((s) => Math.min(s + 1, STEP_COUNT - 1));
  };

  const clearAttachment = () => {
    if (attachmentUri && isLocalAttachmentUri(attachmentUri)) URL.revokeObjectURL(attachmentUri);
    setAttachmentUri(null);
    setAttachmentMimeType(null);
    setAttachmentFile(null);
    if (isEdit && existing.data?.attachment_path) setStoredAttachmentCleared(true);
  };

  const clearVideo = () => {
    if (videoAsset?.uri && isLocalAttachmentUri(videoAsset.uri)) URL.revokeObjectURL(videoAsset.uri);
    if (videoAsset?.posterUri && isLocalAttachmentUri(videoAsset.posterUri)) {
      URL.revokeObjectURL(videoAsset.posterUri);
    }
    setVideoAsset(null);
    if (isEdit && existing.data?.video_path) setStoredVideoCleared(true);
  };

  const replaceVideoAsset = (asset: RequestPostVideoAsset) => {
    clearAttachment();
    if (isEdit && existing.data?.attachment_path) setStoredAttachmentCleared(true);
    setVideoAsset((prev) => {
      if (prev?.uri && isLocalAttachmentUri(prev.uri)) URL.revokeObjectURL(prev.uri);
      if (prev?.posterUri && isLocalAttachmentUri(prev.posterUri)) {
        URL.revokeObjectURL(prev.posterUri);
      }
      return asset;
    });
    setStoredVideoCleared(false);
  };

  const hasPostVideo =
    Boolean(videoAsset) || (isEdit && Boolean(existing.data?.video_path) && !storedVideoCleared);
  const hasPostPhoto =
    !hasPostVideo &&
    (Boolean(attachmentUri) ||
      (isEdit && Boolean(existing.data?.attachment_path) && !storedAttachmentCleared));

  const chooseVideo = async (source: 'camera' | 'library') => {
    if (source === 'camera' && canUseLivePostVideoRecorder()) {
      setVideoRecorderOpen(true);
      return;
    }
    setVideoLoading(true);
    try {
      const asset =
        source === 'camera' ? await recordRequestPostVideo() : await chooseRequestPostVideoFromLibrary();
      if (!asset) return;
      replaceVideoAsset(asset);
    } catch (e) {
      toast.warning(e instanceof Error ? e.message : 'Could not add a video.');
    } finally {
      setVideoLoading(false);
    }
  };

  const choosePhoto = async (source: 'camera' | 'library') => {
    try {
      const asset = source === 'camera' ? await takeRequestPhoto() : await chooseRequestPhotoFromLibrary();
      if (!asset) return;
      clearVideo();
      setStoredVideoCleared(true);
      if (attachmentUri && isLocalAttachmentUri(attachmentUri)) URL.revokeObjectURL(attachmentUri);
      setAttachmentUri(asset.uri);
      setAttachmentMimeType(asset.mimeType ?? null);
      setAttachmentFile(asset.file ?? null);
    } catch (e) {
      toast.warning(e instanceof Error ? e.message : 'Could not add a photo.');
    }
  };

  const uploadVideoIfNeeded = async () => {
    if (!videoAsset || !isLocalAttachmentUri(videoAsset.uri)) return null;
    if (!userId) throw new Error('Sign in to create a project.');
    setPostSubmitOverlay({
      open: true,
      phase: 'video',
      progressPercent: null,
      label: 'Uploading video…',
    });
    return await uploadRequestPostVideo(userId, videoAsset, (percent) => {
      setPostSubmitOverlay((prev) =>
        prev.open && prev.phase === 'video' ? { ...prev, progressPercent: percent } : prev,
      );
    });
  };

  const uploadAttachmentIfNeeded = async (): Promise<string | null> => {
    if (!attachmentUri || !isLocalAttachmentUri(attachmentUri)) return null;
    if (!userId) throw new Error('Sign in to create a project.');
    setPostSubmitOverlay({
      open: true,
      phase: 'photo',
      progressPercent: null,
      label: 'Uploading photo…',
    });
    return await uploadRequestPhoto(
      userId,
      {
        uri: attachmentUri,
        mimeType: attachmentMimeType,
        file: attachmentFile ?? undefined,
      },
      (percent) => {
        setPostSubmitOverlay((prev) =>
          prev.open && prev.phase === 'photo' ? { ...prev, progressPercent: percent } : prev,
        );
      },
    );
  };

  const ensurePremium = async () => {
    if (canCreate) return true;
    try {
      await startTrial.mutateAsync();
      return true;
    } catch (err) {
      toast.warning(
        err instanceof Error ? err.message : 'Premium is required to create collaborative projects.',
      );
      return false;
    }
  };

  const submitProject = async (_postPosition: Position, locationLabel: string): Promise<boolean> => {
    const fundingMessage = fundingValidationMessage(budget, minTarget, minContribution);
    if (fundingMessage || parsedBudget === null || parsedMinTarget === null || parsedMinContribution === null) {
      setFieldErrors((c) => ({ ...c, funding: fundingMessage }));
      setStep(2);
      setLocationModalError('Check your funding amounts and try again.');
      return false;
    }

    if (!isEdit && !(await ensurePremium())) {
      setLocationModalError('Premium trial is required to create collaborative projects.');
      return false;
    }

    setError(null);
    setPosition(_postPosition);
    setAreaLabel(locationLabel);
    const fundingDate = effectiveFundingDeadline;

    try {
      const uploadedPath = await uploadAttachmentIfNeeded();
      const uploadedVideo = await uploadVideoIfNeeded();
      const postingVideo = Boolean(uploadedVideo ?? videoAsset);
      const postingPhoto = Boolean(uploadedPath ?? (attachmentUri && isLocalAttachmentUri(attachmentUri)));
      let attachmentPath: string | null | undefined =
        uploadedPath ??
        (isEdit &&
        existing.data?.attachment_path &&
        !storedAttachmentCleared &&
        !postingVideo
          ? existing.data.attachment_path
          : postingPhoto
            ? null
            : isEdit && storedAttachmentCleared
              ? ''
              : null);
      if (postingVideo) {
        attachmentPath = isEdit ? '' : null;
      }
      const payload = {
        title: trimmedTitle,
        description,
        budgetTotalMajor: parsedBudget,
        minFundingTargetMajor: parsedMinTarget,
        minContributionMajor: parsedMinContribution,
        fundingDeadlineDate: new Date(`${localDateIso(fundingDate)}T12:00:00`),
        fundingDeadlineTime: fundingMode === 'future' ? fundingDeadlineAt : null,
        fundingVisibility: visibility,
        tags,
        attachmentPath,
        ...(uploadedVideo
          ? {
              videoPath: uploadedVideo.videoPath,
              videoPosterPath: uploadedVideo.posterPath,
              videoDurationMs: uploadedVideo.durationMs,
            }
          : storedVideoCleared
            ? { videoPath: '' as const }
            : postingPhoto
              ? {
                  videoPath: isEdit ? ('' as const) : null,
                  videoPosterPath: null,
                  videoDurationMs: null,
                }
              : isEdit
                ? {}
                : {
                    videoPath: null,
                    videoPosterPath: null,
                    videoDurationMs: null,
                  }),
        latitude: _postPosition.latitude,
        longitude: _postPosition.longitude,
        locationLabel,
      };
      setPostSubmitOverlay({
        open: true,
        phase: 'posting',
        progressPercent: null,
        label: postingPhaseLabel('project', isEdit),
      });
      if (isEdit && editProjectId) {
        await update.mutateAsync(payload);
        toast.success('Project updated');
        onSuccess(`/project/${editProjectId}`);
        return true;
      }
      const projectId = await create.mutateAsync({
        ...payload,
        sourceProjectId: reuseSeed?.sourceProjectId,
      });
      toast.success('Project published');
      onSuccess(`/project/${projectId}`);
      return true;
    } catch (e) {
      if (isProjectEditLockedError(e)) {
        showProjectEditLockedToast();
      }
      const message = toUserMessage(e);
      setError(message);
      setLocationModalError(message);
      return false;
    } finally {
      setPostSubmitOverlay(POST_SUBMIT_OVERLAY_IDLE);
    }
  };

  const finishCreateWithPlace = async (postPosition: Position, locationLabel: string): Promise<boolean> => {
    const created = await submitProject(postPosition, locationLabel);
    if (created) {
      setLocationModalOpen(false);
      setLocationModalError(null);
    }
    return created;
  };

  const selectSavedPlaceForCreate = (place: SavedLocation) => {
    setLocationModalError(null);
    void touchSavedLocation
      .mutateAsync(place.saved_location_id)
      .then(() =>
        finishCreateWithPlace(savedLocationPosition(place), place.location_label.trim()),
      )
      .catch((err: unknown) => {
        setLocationModalError(err instanceof Error ? err.message : 'Could not use this saved place.');
      });
  };

  const shareLocationForCreate = () => {
    setLocationModalError(null);
    const positionRequest = requestPosition({ fresh: true });
    void (async () => {
      try {
        const result = await positionRequest;
        setForegroundPermission(await readForegroundPermission());
        if (!result.ok) {
          setLocationModalError(
            positionErrorMessage(result, 'Turn it on in browser settings to create this project.'),
          );
          return;
        }
        const suggestion = await suggestAreaLabel(result.position);
        const locationLabel = suggestion?.trim();
        if (!locationLabel || locationLabel.length < 2) {
          setLocationModalError(
            'We got your position but could not name the area. Try again or pick a saved place.',
          );
          return;
        }
        const created = await finishCreateWithPlace(result.position, locationLabel);
        if (created && saveLocationForFuture) {
          try {
            await upsertSavedLocation.mutateAsync({
              locationLabel,
              position: result.position,
            });
          } catch {
            toast.warning('Could not save this place for later.');
          }
        }
      } catch {
        setLocationModalError('Could not get your location. Try again.');
      }
    })();
  };

  const handleCreatePress = () => {
    const fundingMessage = fundingValidationMessage(budget, minTarget, minContribution);
    if (fundingMessage || parsedBudget === null || parsedMinTarget === null || parsedMinContribution === null) {
      setFieldErrors((c) => ({ ...c, funding: fundingMessage }));
      setStep(2);
      return;
    }

    const label = areaLabel.trim();
    if (position && label.length >= 2) {
      void submitProject(position, label);
      return;
    }

    void (async () => {
      const permission = await readForegroundPermission();
      setForegroundPermission(permission);
      setLocationModalError(null);
      setLocationModalOpen(true);
    })();
  };

  const visibilityLabel = visibility === 'invite_only' ? 'Private' : 'Public';
  const deadlineLabel = expirySummaryLabel(
    fundingMode === 'today' ? 'future' : fundingMode,
    effectiveFundingDeadline,
  );
  const reviewLocation = areaLabel.trim() || 'Selected when you create';

  const wizardFooter = (
    <div className="px-6 pb-8">
      {isLastStep ? (
        <ActiveBarButton
          label={isEdit ? 'Save changes' : 'Create project'}
          disabled={!stepValid.every(Boolean)}
          onClick={handleCreatePress}
        />
      ) : (
        <ActiveBarButton label="Next" disabled={!stepValid[step]} onClick={goNext} />
      )}
    </div>
  );

  if ((!isEdit && showQuerySkeleton(entitlements)) || (isEdit && existing.isPending)) {
    return (
      <Screen className="h-full min-h-[100dvh]">
        <WizardScreenSkeleton />
      </Screen>
    );
  }

  if (isEdit && existing.isError) {
    return (
      <Screen className="h-full min-h-[100dvh]">
        <InlineError error={existing.error} onRetry={() => void existing.refetch()} />
      </Screen>
    );
  }

  return (
    <>
    <Screen className="h-full min-h-[100dvh]">
      <KeyboardStickyFooter className="min-h-0 flex-1" footer={wizardFooter}>
        <WizardHeader
          title={isEdit ? 'Edit project' : 'New project'}
          step={step}
          stepCount={STEP_COUNT}
          onClose={abortWizardAndClose}
          onBack={step > 0 ? goBack : undefined}
        />
        <WizardProgress step={step} stepCount={STEP_COUNT} />

        <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
          {step === 0 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-bold leading-9 text-ink">What do you need?</h2>
              <p className="text-base text-muted">Keep it short and concise.</p>
              <StepTextArea
                inputRef={titleInputRef}
                autoFocus
                value={title}
                onChange={(value) => {
                  setTitle(value);
                  setFieldErrors((c) => ({ ...c, title: null }));
                }}
                placeholder="e.g. Community borehole, Street lighting…"
                maxLength={CREATE_TITLE_LIMITS.max}
                minHeight={120}
                textClassName="text-xl font-semibold"
              />
              {fieldErrors.title ? (
                <StepFieldError message={fieldErrors.title} />
              ) : trimmedTitle.length > 0 && trimmedTitle.length < CREATE_TITLE_LIMITS.min ? (
                <p className="text-sm text-muted">
                  At least {CREATE_TITLE_LIMITS.min} characters to continue.
                </p>
              ) : null}
            </div>
          ) : null}

          {step === 1 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-bold leading-9 text-ink">Tell us more</h2>
              <p className="text-base text-muted">What does success look like?</p>
              <StepTextArea
                value={description}
                onChange={(value) => {
                  setDescription(value);
                  setFieldErrors((c) => ({ ...c, description: null }));
                }}
                placeholder="Goals, who benefits, how work will be coordinated…"
                maxLength={DESCRIPTION_LIMITS.max}
                minHeight={200}
                textClassName="text-lg"
              />
              {fieldErrors.description ? <StepFieldError message={fieldErrors.description} /> : null}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="flex flex-col gap-4">
              <h2 className="text-3xl font-bold leading-9 text-ink">Funding targets</h2>
              <p className="text-base text-muted">Set your budget and contribution limits.</p>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-ink">Total budget</p>
                <div className="rounded-2xl bg-surface px-5 py-4">
                  <MoneyAmountInput
                    inputRef={budgetInputRef}
                    autoFocus
                    accessibilityLabel="Total budget"
                    value={budget}
                    onChangeText={(text) => {
                      setBudget(text.replace(/[^\d]/g, ''));
                      setFieldErrors((c) => ({ ...c, funding: null }));
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-ink">Minimum funding target</p>
                <div className="rounded-2xl bg-surface px-5 py-4">
                  <MoneyAmountInput
                    accessibilityLabel="Minimum funding target"
                    value={minTarget}
                    onChangeText={(text) => {
                      setMinTarget(text.replace(/[^\d]/g, ''));
                      setFieldErrors((c) => ({ ...c, funding: null }));
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-ink">Minimum contribution</p>
                <div className="rounded-2xl bg-surface px-5 py-4">
                  <MoneyAmountInput
                    accessibilityLabel="Minimum contribution"
                    value={minContribution}
                    onChangeText={(text) => {
                      setMinContribution(text.replace(/[^\d]/g, ''));
                      setFieldErrors((c) => ({ ...c, funding: null }));
                    }}
                  />
                </div>
              </div>
              {fieldErrors.funding ? <StepFieldError message={fieldErrors.funding} /> : null}
            </div>
          ) : null}

          {step === 3 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-bold leading-9 text-ink">Funding deadline</h2>
              <p className="text-base text-muted">When should fundraising close?</p>
              <div className="flex flex-row gap-3">
                <WizardWhenPill
                  label="Today"
                  selected={fundingMode === 'today'}
                  onClick={() => setFundingMode('today')}
                />
                <WizardWhenPill
                  label="Future date"
                  selected={fundingMode === 'future'}
                  onClick={() => setFundingMode('future')}
                />
              </div>
              <p className="text-sm text-muted">{deadlineLabel}</p>
              {fundingMode === 'future' ? (
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(fundingDeadlineAt)}
                  onChange={(event) => {
                    const next = new Date(event.target.value);
                    if (!Number.isNaN(next.getTime())) {
                      setFundingDeadlineAt((prev) =>
                        set(prev, {
                          year: next.getFullYear(),
                          month: next.getMonth(),
                          date: next.getDate(),
                          hours: next.getHours(),
                          minutes: next.getMinutes(),
                        }),
                      );
                    }
                  }}
                  className="rounded-xl border border-hairline bg-surface px-4 py-3 text-base text-ink"
                />
              ) : null}
            </div>
          ) : null}

          {step === 4 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-bold leading-9 text-ink">Who can see funding?</h2>
              <p className="text-base text-muted">Control who can view contribution progress.</p>
              <div className="flex flex-row gap-3">
                <WizardWhenPill
                  label="Public"
                  selected={visibility === 'public'}
                  onClick={() => setVisibility('public')}
                />
                <WizardWhenPill
                  label="Private"
                  selected={visibility === 'invite_only'}
                  onClick={() => setVisibility('invite_only')}
                />
              </div>
              {visibility === 'invite_only' ? (
                <p className="text-base text-muted">
                  Won&apos;t appear in the home feed. Only people you invite can contribute.
                </p>
              ) : null}
            </div>
          ) : null}

          {step === 5 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-bold leading-9 text-ink">Tags</h2>
              <p className="text-base text-muted">Help people discover your project.</p>
              <ProjectTagPicker selected={tags} onChange={setTags} />
            </div>
          ) : null}

          {step === 6 ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3">
                <h2 className="text-3xl font-bold leading-9 text-ink">Add a photo or video?</h2>
                <p className="text-base text-muted">
                  Optional. One photo or short video (10 seconds max)
                </p>
                <RequestPostMediaActions
                  disabled={postSubmitOverlay.open}
                  loading={videoLoading}
                  onTakePhoto={() => void choosePhoto('camera')}
                  onRecordVideo={() => void chooseVideo('camera')}
                  onChoosePhoto={() => void choosePhoto('library')}
                  onChooseVideo={() => void chooseVideo('library')}
                />
              </div>

              {parsedBudget !== null && parsedMinTarget !== null && parsedMinContribution !== null ? (
                <ProjectReviewBeforePostCard
                  title={trimmedTitle}
                  description={description.trim()}
                  budgetMajor={parsedBudget}
                  minTargetMajor={parsedMinTarget}
                  minContributionMajor={parsedMinContribution}
                  deadlineLabel={deadlineLabel}
                  visibilityLabel={visibilityLabel}
                  locationLabel={reviewLocation}
                  tagNames={tags.map((t) => t.name)}
                  previewUri={
                    hasPostPhoto && !hasPostVideo
                      ? (attachmentUri ?? savedAttachmentUrl.data ?? null)
                      : null
                  }
                  videoPreviewUri={
                    hasPostVideo && !hasPostPhoto
                      ? (videoAsset?.uri ?? savedVideoUrl.data ?? null)
                      : null
                  }
                  videoPosterPreviewUri={
                    hasPostVideo && !hasPostPhoto
                      ? (videoAsset?.posterUri ?? savedVideoPosterUrl.data ?? null)
                      : null
                  }
                  onRemovePhoto={clearAttachment}
                  onRemoveVideo={clearVideo}
                  removePhotoDisabled={postSubmitOverlay.open}
                  removeVideoDisabled={postSubmitOverlay.open}
                />
              ) : null}

              {error ? <InlineError message={error} /> : null}
              {create.isError ? <InlineError error={create.error} /> : null}
              {update.isError ? <InlineError error={update.error} /> : null}
            </div>
          ) : null}
        </div>
      </KeyboardStickyFooter>
    </Screen>

    <RequestPostSubmitOverlay
      open={postSubmitOverlay.open}
      phase={postSubmitOverlay.phase}
      progressPercent={postSubmitOverlay.progressPercent}
      label={postSubmitOverlay.label}
    />

    {videoRecorderOpen ? (
      <LiveRequestPostVideoCapture
        onClose={() => setVideoRecorderOpen(false)}
        onCaptured={(asset) => {
          replaceVideoAsset(asset);
          setVideoRecorderOpen(false);
        }}
      />
    ) : null}

    <RequestLocationModal
      nested={false}
      open={locationModalOpen}
      title="Where is this project?"
      body="Pick a saved place or share your current location. Others see a rough area until funding opens."
      onClose={() => {
        setLocationModalOpen(false);
        setLocationModalError(null);
      }}
      loading={false}
      errorMessage={locationModalError}
      locationPermissionDenied={foregroundPermission === 'denied'}
      savedPlaces={savedLocations.data ?? []}
      savedPlacesLoading={savedLocations.isPending}
      saveForFuture={saveLocationForFuture}
      onSaveForFutureChange={setSaveLocationForFuture}
      onSelectSavedPlace={selectSavedPlaceForCreate}
      onShareLocation={() => void shareLocationForCreate()}
    />
    </>
  );
}