'use client';

import type { Editor } from '@tiptap/core';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { postGistWithLocation } from '@/features/gist/gist-post-service';
import { useProfile } from '@/features/profile/api';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import {
  savedLocationPosition,
  useMySavedLocations,
  useTouchSavedLocation,
  useUpsertSavedLocation,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import {
  POST_SUBMIT_OVERLAY_IDLE,
  type PostSubmitOverlayModel,
} from '@/features/requests/post-submit-overlay';
import {
  requestPosition,
  suggestAreaLabel,
  positionErrorMessage,
  type Position,
} from '@/lib/geolocation';

export function useGistComposerPost({
  editor,
  title,
  onPosted,
}: {
  editor: Editor | null;
  title: string;
  onPosted: () => void;
}) {
  const userId = useOptionalUserId();
  const profile = useProfile(userId);
  const queryClient = useQueryClient();
  const savedPlaces = useMySavedLocations();
  const touchSavedLocation = useTouchSavedLocation();
  const upsertSavedLocation = useUpsertSavedLocation();

  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationModalError, setLocationModalError] = useState<string | null>(null);
  const [saveLocationForFuture, setSaveLocationForFuture] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const [areaLabel, setAreaLabel] = useState('');
  const [postSubmitOverlay, setPostSubmitOverlay] =
    useState<PostSubmitOverlayModel>(POST_SUBMIT_OVERLAY_IDLE);
  const submitLockRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const pendingFeelRef = useRef<GistPostFeel | null>(null);
  const gistVideoUploadAbortRef = useRef<AbortController | null>(null);

  const cancelGistVideoUpload = useCallback(() => {
    gistVideoUploadAbortRef.current?.abort();
    setPostSubmitOverlay(POST_SUBMIT_OVERLAY_IDLE);
  }, []);

  const acquireSubmitLock = useCallback(() => {
    if (submitLockRef.current) return false;
    submitLockRef.current = true;
    setSubmitting(true);
    return true;
  }, []);

  const releaseSubmitLock = useCallback(() => {
    submitLockRef.current = false;
    setSubmitting(false);
  }, []);

  const finishPostWithLocation = useCallback(
    async (postPosition: Position, locationLabel: string, feel: GistPostFeel) => {
      if (!editor || !userId) {
        toast.error('Sign in to post a gist.');
        releaseSubmitLock();
        return false;
      }

      const outcome = await postGistWithLocation({
        userId,
        title,
        body: editor.getJSON(),
        feel,
        postPosition,
        locationLabel,
        authorDisplayName: profile.data?.display_name ?? null,
        authorAvatarPath: profile.data?.avatar_path ?? null,
        callbacks: { setPostSubmitOverlay, gistVideoUploadAbortRef },
        queryClient,
      });

      if (outcome === 'posted') {
        setLocationModalOpen(false);
        setLocationModalError(null);
        onPosted();
        return true;
      }
      if (outcome === 'failed') {
        setLocationModalError('Could not post this gist. Try again.');
      }
      releaseSubmitLock();
      return false;
    },
    [editor, onPosted, profile.data?.avatar_path, profile.data?.display_name, queryClient, releaseSubmitLock, title, userId],
  );

  const beginLocationStep = useCallback(
    (feel: GistPostFeel) => {
      if (!userId) {
        toast.error('Sign in to post a gist.');
        return;
      }
      pendingFeelRef.current = feel;
      const label = areaLabel.trim();
      if (position && label.length >= 2) {
        if (!acquireSubmitLock()) return;
        void finishPostWithLocation(position, label, feel);
        return;
      }
      setLocationModalError(null);
      setLocationModalOpen(true);
    },
    [acquireSubmitLock, areaLabel, finishPostWithLocation, position, userId],
  );

  const selectSavedPlaceForPost = useCallback(
    (place: SavedLocation) => {
      const feel = pendingFeelRef.current;
      if (!feel) return;
      if (!acquireSubmitLock()) return;
      setLocationModalError(null);
      void touchSavedLocation
        .mutateAsync(place.saved_location_id)
        .then(() =>
          finishPostWithLocation(savedLocationPosition(place), place.location_label.trim(), feel),
        )
        .catch((err: unknown) => {
          setLocationModalError(
            err instanceof Error ? err.message : 'Could not use this saved place.',
          );
          releaseSubmitLock();
        });
    },
    [acquireSubmitLock, finishPostWithLocation, releaseSubmitLock, touchSavedLocation],
  );

  const shareLocationForPost = useCallback(() => {
    const feel = pendingFeelRef.current;
    if (!feel) return;
    if (!acquireSubmitLock()) return;
    setLocationModalError(null);
    const positionRequest = requestPosition({ fresh: true });

    void (async () => {
      try {
        const result = await positionRequest;

        if (!result.ok) {
          setLocationModalError(
            positionErrorMessage(result, 'Turn it on in browser settings to post this gist.'),
          );
          releaseSubmitLock();
          return;
        }

        const suggestion = await suggestAreaLabel(result.position);
        const locationLabel = suggestion?.trim();
        if (!locationLabel || locationLabel.length < 2) {
          setLocationModalError(
            'We got your position but could not name the area. Try again or pick a saved place.',
          );
          releaseSubmitLock();
          return;
        }

        setPosition(result.position);
        setAreaLabel(locationLabel);
        const posted = await finishPostWithLocation(result.position, locationLabel, feel);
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
        releaseSubmitLock();
      }
    })();
  }, [acquireSubmitLock, finishPostWithLocation, releaseSubmitLock, saveLocationForFuture, upsertSavedLocation]);

  const closeLocationModal = useCallback(() => {
    setLocationModalOpen(false);
    setLocationModalError(null);
  }, []);

  return {
    beginLocationStep,
    locationModalOpen,
    locationModalError,
    saveLocationForFuture,
    setSaveLocationForFuture,
    savedPlaces: savedPlaces.data ?? [],
    savedPlacesLoading: savedPlaces.isPending,
    selectSavedPlaceForPost,
    shareLocationForPost,
    closeLocationModal,
    postSubmitOverlay,
    postInFlight: postSubmitOverlay.open,
    submitting,
    cancelGistVideoUpload,
  };
}