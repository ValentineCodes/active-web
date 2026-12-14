'use client';

import { addHours, format, set, startOfTomorrow } from 'date-fns';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  isLocalAttachmentUri,
  StepFieldError,
  StepTextArea,
  WizardHeader,
  WizardProgress,
} from '@/components/create-flow/wizard-chrome';
import { KeyboardStickyFooter } from '@/components/layout/KeyboardStickyFooter';
import { RequestLocationModal } from '@/components/RequestLocationModal';
import { MilestonePlanEditor } from '@/components/request-flow/MilestonePlanEditor';
import { PaymentStructureSelector } from '@/components/request-flow/PaymentStructureSelector';
import { RequestReviewBeforePostCard } from '@/components/request-flow/RequestReviewBeforePostCard';
import { RequestTagPickerAfterNavigation } from '@/components/request-flow/RequestTagPicker';
import { ActiveBarButton } from '@/components/ui/ActiveBarButton';
import { IconButton } from '@/components/ui/IconButton';
import { Screen } from '@/components/ui/Screen';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { MoneyAmountInput } from '@/components/ui/MoneyAmountInput';
import { WizardScreenSkeleton } from '@/components/ui/content-skeletons';
import { InlineError } from '@/components/ui/StateView';
import { CREATE_TITLE_LIMITS, DESCRIPTION_LIMITS, MARKET, REQUEST_REQUIRES_FUNDING } from '@/config/index';
import {
  savedLocationPosition,
  useMySavedLocations,
  useTouchSavedLocation,
  useUpsertSavedLocation,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import { isFundedOffer, summarizeRequestFunding } from '@/features/requests/funding';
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
import {
  defaultMilestoneDraftItems,
  milestoneDraftsAllocatedMajor,
  validateMilestoneDraftItems,
  type MilestoneDraftItem,
  type PaymentStructure,
} from '@/features/requests/milestones';
import { resolveRequestExpiresAtIso } from '@/features/requests/request-expiry';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { useCreateRequest, useMyRequest, useUpdateRequest } from '@/features/requests/requester-api';
import type { ReuseRequestSeed } from '@/features/requests/reuse';
import {
  MAX_REQUEST_TAGS,
  resolveRequestTagsFromApiLabels,
  useTagCatalogue,
  type RequestTag,
} from '@/features/requests/tags';
import { useMyWallet } from '@/features/wallet/api';
import {
  positionErrorMessage,
  readForegroundPermission,
  requestPosition,
  suggestAreaLabel,
  type ForegroundPermission,
  type Position,
} from '@/lib/geolocation';
import { cn } from '@/lib/cn';
import { formatDetailDeadlineRelative, formatMoney } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';
import { useUserId } from '@/features/auth/use-user-id';
import { useColors } from '@/theme/ThemeProvider';

const STEP_COUNT = 6;

type WhenMode = 'now' | 'later';

function defaultLaterAt() {
  return set(startOfTomorrow(), { hours: 9, minutes: 0, seconds: 0, milliseconds: 0 });
}

function isFutureSchedule(at: Date) {
  return at.getTime() > Date.now();
}

function whenSummary(mode: WhenMode, laterAt: Date): string {
  if (mode === 'now') return 'today';
  return formatDetailDeadlineRelative(laterAt.toISOString());
}

function toDateInputValue(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toTimeInputValue(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}


function LaterScheduleEditor({
  laterAt,
  laterTimeError,
  onLaterAtChange,
}: {
  laterAt: Date;
  laterTimeError: boolean;
  onLaterAtChange: (next: Date) => void;
}) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const reviewWhen = formatDetailDeadlineRelative(laterAt.toISOString());
  const minDate = toDateInputValue(new Date());
  const maxDate = toDateInputValue(addHours(new Date(), 24 * 30));

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
      <p className="text-base font-semibold text-ink">{reviewWhen}</p>
      {laterTimeError ? <p className="text-sm text-warning">Choose a time in the future.</p> : null}
      <div className="flex flex-row flex-wrap gap-2">
        <button
          type="button"
          onClick={() => dateInputRef.current?.showPicker?.() ?? dateInputRef.current?.click()}
          className="rounded-2xl bg-canvas px-4 py-3 text-base font-semibold text-ink active:opacity-90"
        >
          {format(laterAt, 'd MMM yyyy')}
        </button>
        <button
          type="button"
          onClick={() => timeInputRef.current?.showPicker?.() ?? timeInputRef.current?.click()}
          className="rounded-2xl bg-canvas px-4 py-3 text-base font-semibold text-ink active:opacity-90"
        >
          {format(laterAt, 'HH:mm')}
        </button>
      </div>
      <input
        ref={dateInputRef}
        type="date"
        value={toDateInputValue(laterAt)}
        min={minDate}
        max={maxDate}
        onChange={(e) => {
          const [year, month, day] = e.target.value.split('-').map(Number);
          if (!year || !month || !day) return;
          onLaterAtChange(set(laterAt, { year, month: month - 1, date: day }));
        }}
        className="sr-only"
        tabIndex={-1}
      />
      <input
        ref={timeInputRef}
        type="time"
        value={toTimeInputValue(laterAt)}
        onChange={(e) => {
          const [hours, minutes] = e.target.value.split(':').map(Number);
          if (Number.isNaN(hours) || Number.isNaN(minutes)) return;
          onLaterAtChange(set(laterAt, { hours, minutes, seconds: 0, milliseconds: 0 }));
        }}
        className="sr-only"
        tabIndex={-1}
      />
    </div>
  );
}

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

function amountValidationMessage(
  amount: string,
  parsedAmount: number | null,
  amountError: string | null,
): string | null {
  if (amountError) return amountError;
  if (!REQUEST_REQUIRES_FUNDING) return null;
  if (!amount.trim() || parsedAmount === null || !isFundedOffer(parsedAmount)) {
    return 'Enter a valid offer amount to continue.';
  }
  return null;
}

function WhenPill({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        'flex-1 rounded-2xl px-4 py-4 text-center text-base font-semibold active:opacity-90',
        selected ? 'bg-active text-on-brand' : 'bg-surface text-ink',
      )}
    >
      {label}
    </button>
  );
}

export function RequestCreateWizard({
  onClose,
  onSuccess,
  editRequestId,
  reuseSeed,
}: {
  onClose: () => void;
  onSuccess: (href: string) => void;
  editRequestId?: string;
  reuseSeed?: ReuseRequestSeed;
}) {
  const isEdit = Boolean(editRequestId);
  const userId = useUserId();
  const create = useCreateRequest();
  const update = useUpdateRequest(editRequestId ?? '');
  const existing = useMyRequest(editRequestId ?? '');
  const tagsQuery = useTagCatalogue();
  const seededEditRef = useRef(false);
  const seededReuseRef = useRef(false);
  const wallet = useMyWallet();
  const savedLocations = useMySavedLocations();
  const touchSavedLocation = useTouchSavedLocation();
  const upsertSavedLocation = useUpsertSavedLocation();

  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [whenMode, setWhenMode] = useState<WhenMode>('now');
  const [laterAt, setLaterAt] = useState(defaultLaterAt);
  const [laterTimeError, setLaterTimeError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({
    title: null as string | null,
    description: null as string | null,
    amount: null as string | null,
  });
  const [amount, setAmount] = useState('');
  const [paymentStructure, setPaymentStructure] = useState<PaymentStructure>('single');
  const [milestoneDrafts, setMilestoneDrafts] = useState<MilestoneDraftItem[]>(
    defaultMilestoneDraftItems(),
  );
  const [milestoneValidationMessage, setMilestoneValidationMessage] = useState<string | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [areaLabel, setAreaLabel] = useState('');
  const [selectedTags, setSelectedTags] = useState<RequestTag[]>([]);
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
  const [error, setError] = useState<string | null>(null);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationModalError, setLocationModalError] = useState<string | null>(null);
  const [foregroundPermission, setForegroundPermission] = useState<ForegroundPermission>('undetermined');
  const [saveLocationForFuture, setSaveLocationForFuture] = useState(true);

  const titleInputRef = useRef<HTMLTextAreaElement>(null);
  const descriptionInputRef = useRef<HTMLTextAreaElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const savedAttachmentUrl = useRequestAttachmentUrl(
    isEdit && !attachmentUri && !storedAttachmentCleared ? existing.data?.attachment_path : null,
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

  useEffect(() => {
    if (!isEdit || !existing.data || seededEditRef.current || !tagsQuery.data) return;
    const row = existing.data;
    seededEditRef.current = true;
    setTitle(row.title ?? '');
    setDescription(row.description ?? '');
    if (row.offered_amount != null) {
      setAmount(String(row.offered_amount));
    }
    if (row.latitude != null && row.longitude != null) {
      setPosition({ latitude: row.latitude, longitude: row.longitude });
    }
    if (row.location_label) {
      setAreaLabel(row.location_label);
    }
    if (row.scheduled_for) {
      const scheduled = new Date(row.scheduled_for);
      if (!Number.isNaN(scheduled.getTime()) && scheduled.getTime() > Date.now()) {
        setWhenMode('later');
        setLaterAt(scheduled);
      }
    }
    const tags = resolveRequestTagsFromApiLabels(row.tag_slugs ?? [], tagsQuery.data);
    if (tags.length > 0) {
      setSelectedTags(tags);
    }
  }, [existing.data, isEdit, tagsQuery.data]);

  useEffect(() => {
    if (isEdit || !reuseSeed || seededReuseRef.current) return;
    seededReuseRef.current = true;
    setTitle(reuseSeed.title);
    setDescription(reuseSeed.description ?? '');
    setAmount(String(reuseSeed.offeredAmount));
    setPosition({ latitude: reuseSeed.latitude, longitude: reuseSeed.longitude });
    setAreaLabel(reuseSeed.locationLabel);
    setWhenMode('now');
  }, [isEdit, reuseSeed]);

  const trimmedTitle = title.trim();
  const trimmedDescription = description.trim();
  const parsedAmount = amount.trim() ? Number(amount.replace(/[^\d.]/g, '')) : null;
  const amountError =
    parsedAmount !== null && (Number.isNaN(parsedAmount) || parsedAmount < 0)
      ? 'Enter a valid amount.'
      : null;
  const descriptionValid = trimmedDescription.length <= DESCRIPTION_LIMITS.max;

  const milestoneStepValid =
    paymentStructure !== 'milestone' ||
    (parsedAmount !== null &&
      !amountError &&
      isFundedOffer(parsedAmount) &&
      validateMilestoneDraftItems(milestoneDrafts, parsedAmount).ok);

  const stepValid = [
    trimmedTitle.length >= CREATE_TITLE_LIMITS.min && trimmedTitle.length <= CREATE_TITLE_LIMITS.max,
    descriptionValid,
    (REQUEST_REQUIRES_FUNDING ? isFundedOffer(parsedAmount) && !amountError : amountError === null) &&
      milestoneStepValid,
    whenMode === 'now' || isFutureSchedule(laterAt),
    true,
    true,
  ];

  const isLastStep = step === STEP_COUNT - 1;
  const funding =
    parsedAmount !== null && isFundedOffer(parsedAmount) ? summarizeRequestFunding(parsedAmount) : null;
  const reviewWhen = whenSummary(whenMode, laterAt);
  const formCoreValid = stepValid[0] && stepValid[1] && stepValid[2] && stepValid[3];
  const reviewAmount =
    parsedAmount !== null && isFundedOffer(parsedAmount) ? formatMoney(parsedAmount, MARKET.currency) : null;
  const reviewLocation = areaLabel.trim() || 'My location';

  const onMilestoneDraftsChange = (next: MilestoneDraftItem[]) => {
    setMilestoneDrafts(next);
    if (paymentStructure === 'milestone') {
      const allocated = milestoneDraftsAllocatedMajor(next);
      if (allocated > 0) {
        setAmount(String(allocated));
      }
    }
  };

  useLayoutEffect(() => {
    if (step !== 0 && step !== 2) return;

    const ref = step === 0 ? titleInputRef : amountInputRef;
    const startDelayMs = step === 0 ? 450 : 80;
    let cancelled = false;
    let timeoutId = 0;
    let rafId = 0;
    let attempts = 0;

    const focusTarget = () => {
      if (cancelled) return;
      const el = ref.current;
      if (el) {
        try {
          el.focus({ preventScroll: true });
        } catch {
          el.focus();
        }
        return;
      }
      attempts += 1;
      if (attempts < 24) {
        rafId = requestAnimationFrame(focusTarget);
      }
    };

    timeoutId = window.setTimeout(() => {
      focusTarget();
    }, startDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
    };
  }, [step]);

  const goBack = () => setStep((s) => Math.max(0, s - 1));

  const goNext = () => {
    if (isLastStep) return;
    if (step === 0) {
      const message = titleValidationMessage(title);
      if (message) {
        setFieldErrors((current) => ({ ...current, title: message }));
        return;
      }
      setFieldErrors((current) => ({ ...current, title: null }));
    }
    if (step === 1) {
      const message = descriptionValidationMessage(description);
      if (message) {
        setFieldErrors((current) => ({ ...current, description: message }));
        return;
      }
      setFieldErrors((current) => ({ ...current, description: null }));
    }
    if (step === 2) {
      const message = amountValidationMessage(amount, parsedAmount, amountError);
      if (message) {
        setFieldErrors((current) => ({ ...current, amount: message }));
        return;
      }
      if (paymentStructure === 'milestone' && parsedAmount !== null) {
        const validation = validateMilestoneDraftItems(milestoneDrafts, parsedAmount);
        if (!validation.ok) {
          setMilestoneValidationMessage(validation.message);
          toast.warning(validation.message);
          return;
        }
        setMilestoneValidationMessage(null);
      }
      setFieldErrors((current) => ({ ...current, amount: null }));
    }
    if (step === 3 && !stepValid[3]) {
      setLaterTimeError(true);
      return;
    }

    setLaterTimeError(false);
    setStep((s) => Math.min(s + 1, STEP_COUNT - 1));
  };

  const setSelectedTagsSafe = (tags: RequestTag[]) => {
    setSelectedTags(tags.slice(0, MAX_REQUEST_TAGS));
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
    if (!userId) throw new Error('Sign in to create a request.');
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

  const uploadAttachmentIfNeeded = async (): Promise<string | null | undefined> => {
    if (!attachmentUri || !isLocalAttachmentUri(attachmentUri)) {
      return isEdit ? undefined : null;
    }
    if (!userId) throw new Error('Sign in to create a request.');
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

  const postWithLocation = async (postPosition: Position, locationLabel: string): Promise<boolean> => {
    setError(null);

    const expiryMode = whenMode === 'now' ? ('today' as const) : ('future' as const);
    const expiryFutureAt = whenMode === 'now' ? new Date() : laterAt;

    const milestonePayload =
      paymentStructure === 'milestone' && parsedAmount !== null
        ? (() => {
            const validation = validateMilestoneDraftItems(milestoneDrafts, parsedAmount);
            if (!validation.ok) {
              toast.warning(validation.message);
              setLocationModalError(validation.message);
              return null;
            }
            return validation.items;
          })()
        : undefined;

    if (milestonePayload === null) return false;

    const scheduledFor: Date | null =
      whenMode === 'now' ? null : isFutureSchedule(laterAt) ? laterAt : null;

    try {
      const uploadedPath = await uploadAttachmentIfNeeded();
      const uploadedVideo = await uploadVideoIfNeeded();
      setPostSubmitOverlay({
        open: true,
        phase: 'posting',
        progressPercent: null,
        label: postingPhaseLabel('request', isEdit),
      });

      if (isEdit && editRequestId) {
        const postingVideo = Boolean(uploadedVideo ?? videoAsset);
        const postingPhoto = Boolean(
          uploadedPath ?? (attachmentUri && isLocalAttachmentUri(attachmentUri)),
        );

        let attachmentForRpc: string | null | undefined =
          uploadedPath ??
          (existing.data?.attachment_path && !storedAttachmentCleared && !postingVideo
            ? undefined
            : storedAttachmentCleared
              ? ''
              : undefined);
        if (postingVideo) {
          attachmentForRpc = '';
        }

        const videoForRpc = uploadedVideo
          ? {
              videoPath: uploadedVideo.videoPath,
              videoPosterPath: uploadedVideo.posterPath,
              videoDurationMs: uploadedVideo.durationMs,
            }
          : storedVideoCleared
            ? { videoPath: '' as const }
            : postingPhoto
              ? { videoPath: '' as const }
              : {};

        await update.mutateAsync({
          title: trimmedTitle,
          description: trimmedDescription,
          position: postPosition,
          locationLabel,
          scheduledFor,
          offeredAmount: parsedAmount!,
          ...(attachmentForRpc !== undefined ? { attachmentPath: attachmentForRpc } : {}),
          ...videoForRpc,
          tags: selectedTags,
        });
        toast.success('Request updated.');
        onSuccess(`/request/${editRequestId}`);
        return true;
      }

      const expiresAtIso = await resolveRequestExpiresAtIso({
        mode: expiryMode,
        futureAt: expiryFutureAt,
      });
      const attachmentPath = uploadedPath ?? null;
      const requestId = await create.mutateAsync({
        title: trimmedTitle,
        description: trimmedDescription,
        position: postPosition,
        locationLabel,
        expiresAt: new Date(expiresAtIso),
        scheduledFor: null,
        offeredAmount: parsedAmount!,
        attachmentPath: uploadedVideo ? null : attachmentPath,
        videoPath: attachmentPath ? null : (uploadedVideo?.videoPath ?? null),
        videoPosterPath: attachmentPath ? null : (uploadedVideo?.posterPath ?? null),
        videoDurationMs: attachmentPath ? null : (uploadedVideo?.durationMs ?? null),
        tags: selectedTags,
        paymentStructure,
        milestones: paymentStructure === 'milestone' ? milestonePayload : undefined,
        sourceRequestId: reuseSeed?.sourceRequestId,
      });
      toast.success('Request posted.');
      onSuccess(`/request/${requestId}`);
      return true;
    } catch (e) {
      const message = toUserMessage(e);
      setError(message);
      setLocationModalError(message);
      return false;
    } finally {
      setPostSubmitOverlay(POST_SUBMIT_OVERLAY_IDLE);
    }
  };

  const finishPostWithPlace = async (postPosition: Position, locationLabel: string): Promise<boolean> => {
    setPosition(postPosition);
    setAreaLabel(locationLabel);
    const posted = await postWithLocation(postPosition, locationLabel);
    if (posted) {
      setLocationModalOpen(false);
      setLocationModalError(null);
    }
    return posted;
  };

  const selectSavedPlaceForPost = (place: SavedLocation) => {
    setLocationModalError(null);
    void touchSavedLocation
      .mutateAsync(place.saved_location_id)
      .then(() =>
        finishPostWithPlace(savedLocationPosition(place), place.location_label.trim()),
      )
      .catch((err: unknown) => {
        setLocationModalError(err instanceof Error ? err.message : 'Could not use this saved place.');
      });
  };

  const shareLocationForPost = () => {
    setLocationModalError(null);

    // Keep geolocation call in the same turn as the button tap so the browser shows the permission prompt.
    const positionRequest = requestPosition({ fresh: true });

    void (async () => {
      try {
        const result = await positionRequest;
        setForegroundPermission(await readForegroundPermission());

        if (!result.ok) {
          setLocationModalError(
            positionErrorMessage(result, 'Turn it on in browser settings to post this request.'),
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

        const posted = await finishPostWithPlace(result.position, locationLabel);
        if (posted && saveLocationForFuture) {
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

  const handlePostPress = () => {
    const scheduledFor: Date | null =
      whenMode === 'now' ? null : isFutureSchedule(laterAt) ? laterAt : null;

    if (!formCoreValid) {
      if (!stepValid[0]) {
        const message = titleValidationMessage(title);
        setFieldErrors((current) => ({ ...current, title: message }));
        setStep(0);
        return;
      }
      if (!stepValid[1]) {
        const message = descriptionValidationMessage(description);
        setFieldErrors((current) => ({ ...current, description: message }));
        setStep(1);
        return;
      }
      if (!stepValid[2]) {
        const message = amountValidationMessage(amount, parsedAmount, amountError);
        setFieldErrors((current) => ({ ...current, amount: message }));
        setStep(2);
        return;
      }
      if (whenMode === 'later' && scheduledFor === null) {
        setLaterTimeError(true);
        setStep(3);
      }
      return;
    }

    if (whenMode === 'later' && scheduledFor === null) {
      setLaterTimeError(true);
      return;
    }

    const label = areaLabel.trim();
    if (position && label.length >= 2) {
      void postWithLocation(position, label);
      return;
    }

    void (async () => {
      const permission = await readForegroundPermission();
      setForegroundPermission(permission);
      if (permission === 'denied') {
        setError('Location access is off. Turn it on in browser settings to post this request.');
      }
      setLocationModalError(null);
      setLocationModalOpen(true);
    })();
  };

  const submitInFlight = postSubmitOverlay.open;

  if (isEdit && existing.isPending) {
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

  const wizardFooter = (
    <div className="px-6 pb-8">
      {isLastStep ? (
        <ActiveBarButton
          label={isEdit ? 'Save changes' : 'Post request'}
          disabled={!formCoreValid}
          onClick={handlePostPress}
        />
      ) : (
        <ActiveBarButton label="Next" disabled={!stepValid[step]} onClick={goNext} />
      )}
    </div>
  );

  return (
    <>
      <Screen className="h-full min-h-[100dvh]">
      <KeyboardStickyFooter className="min-h-0 flex-1" footer={wizardFooter}>
        <WizardHeader
          title={isEdit ? 'Edit request' : 'New request'}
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
                setFieldErrors((current) => ({ ...current, title: null }));
              }}
              placeholder="e.g. Wash my car, Fix my sink, I need a ride, …"
              maxLength={CREATE_TITLE_LIMITS.max}
              minHeight={120}
              textClassName="text-xl font-semibold"
            />
            {fieldErrors.title ? (
              <StepFieldError message={fieldErrors.title} />
            ) : trimmedTitle.length > 0 && trimmedTitle.length < CREATE_TITLE_LIMITS.min ? (
              <p className="text-sm text-muted">At least {CREATE_TITLE_LIMITS.min} characters to continue.</p>
            ) : null}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl font-bold leading-9 text-ink">Tell us more</h2>
            <p className="text-base text-muted">What does success look like? (optional)</p>
            <StepTextArea
              inputRef={descriptionInputRef}
              value={description}
              onChange={(value) => {
                setDescription(value);
                setFieldErrors((current) => ({ ...current, description: null }));
              }}
              placeholder="e.g. Move my BIG Generator from the ground floor to the second floor…"
              maxLength={DESCRIPTION_LIMITS.max}
              minHeight={200}
              textClassName="text-lg"
            />
            {fieldErrors.description ? <StepFieldError message={fieldErrors.description} /> : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex min-w-0 w-full max-w-full flex-col gap-3">
            <h2 className="text-3xl font-bold leading-9 text-ink">What are you offering?</h2>
            <p className="text-base text-muted">How much you&apos;re willing to pay.</p>
            <div className="rounded-2xl bg-surface px-5 py-6">
              <MoneyAmountInput
                inputRef={amountInputRef}
                autoFocus
                accessibilityLabel="Offer amount"
                value={amount}
                onChangeText={(text) => {
                  setAmount(text.replace(/[^\d]/g, ''));
                  setFieldErrors((current) => ({ ...current, amount: null }));
                }}
                trailing={
                  <div className="flex flex-col items-end pl-3">
                    <span className="text-xs font-medium text-muted">Available</span>
                    {wallet.isPending ? (
                      <span className="text-sm font-semibold text-subtle">…</span>
                    ) : wallet.isError ? (
                      <span className="text-sm font-semibold text-danger">—</span>
                    ) : (
                      <span className="text-sm font-semibold text-ink">
                        {formatMoney(wallet.data?.available ?? 0, wallet.data?.currency ?? MARKET.currency)}
                      </span>
                    )}
                  </div>
                }
              />
            </div>
            {fieldErrors.amount ?? amountError ? (
              <StepFieldError message={fieldErrors.amount ?? amountError ?? ''} />
            ) : null}
            <PaymentStructureSelector
              value={paymentStructure}
              onChange={(next) => {
                setPaymentStructure(next);
                setMilestoneValidationMessage(null);
                if (next === 'milestone' && milestoneDrafts.length < 2) {
                  setMilestoneDrafts(defaultMilestoneDraftItems());
                }
              }}
            />
            {paymentStructure === 'milestone' && isFundedOffer(parsedAmount) ? (
              <MilestonePlanEditor
                items={milestoneDrafts}
                onChange={onMilestoneDraftsChange}
                totalMajor={parsedAmount}
                validationMessage={milestoneValidationMessage}
              />
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl font-bold leading-9 text-ink">When do you need it?</h2>
            <p className="text-base text-muted">People nearby will see your request straight away.</p>
            <div className="flex flex-row gap-3">
              <WhenPill
                label="Now"
                selected={whenMode === 'now'}
                onPress={() => {
                  setWhenMode('now');
                  setLaterTimeError(false);
                }}
              />
              <WhenPill
                label="Later"
                selected={whenMode === 'later'}
                onPress={() => {
                  setWhenMode('later');
                  setLaterTimeError(false);
                }}
              />
            </div>
            {whenMode === 'later' ? (
              <LaterScheduleEditor
                laterAt={laterAt}
                laterTimeError={laterTimeError}
                onLaterAtChange={setLaterAt}
              />
            ) : null}
          </div>
        ) : null}

        {step === 4 ? (
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl font-bold leading-9 text-ink">What kind of help?</h2>
            <p className="text-base text-muted">
              Optional. Pick up to {MAX_REQUEST_TAGS} tags so the right people see your request.
            </p>
            <RequestTagPickerAfterNavigation selected={selectedTags} onChange={setSelectedTagsSafe} />
          </div>
        ) : null}

        {step === 5 ? (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-bold leading-9 text-ink">Add a photo or video?</h2>
              <p className="text-base text-muted">
                Optional. One photo or short video (10 seconds max)
              </p>
              <RequestPostMediaActions
                disabled={submitInFlight}
                loading={videoLoading}
                onTakePhoto={() => void choosePhoto('camera')}
                onRecordVideo={() => void chooseVideo('camera')}
                onChoosePhoto={() => void choosePhoto('library')}
                onChooseVideo={() => void chooseVideo('library')}
              />
            </div>

            <RequestReviewBeforePostCard
              title={trimmedTitle}
              description={trimmedDescription}
              amountLabel={reviewAmount}
              whenLabel={reviewWhen}
              locationLabel={reviewLocation}
              tagSlugs={selectedTags.map((tag) => tag.name)}
              reviewHeading={isEdit ? 'Review before saving' : undefined}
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
              removePhotoDisabled={submitInFlight}
              removeVideoDisabled={submitInFlight}
            />

            {REQUEST_REQUIRES_FUNDING && funding ? (
              <p className="text-sm text-muted">
                {formatMoney(funding.total, funding.currency)} will be held from your wallet when you accept
                someone to help.
              </p>
            ) : null}
            {error ? <InlineError message={error} /> : null}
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
        open={locationModalOpen}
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
        onSelectSavedPlace={selectSavedPlaceForPost}
        onShareLocation={() => void shareLocationForPost()}
      />
    </>
  );
}
