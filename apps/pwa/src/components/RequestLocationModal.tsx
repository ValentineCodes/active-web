'use client';

import { useRef, useState } from 'react';
import { Drawer } from 'vaul';

import { VaulSheet } from '@/components/ui/VaulSheet';
import { ActiveBarButton } from '@/components/ui/ActiveBarButton';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import {
  savedLocationDisplayTitle,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import { formatCoarseLocationLabel } from '@/lib/format';
import {
  offsetPositionNearby,
  positionErrorMessage,
  requestPosition,
  resolveLocationPreview,
  type Position,
} from '@/lib/geolocation';
import { useColors } from '@/theme/ThemeProvider';

type ResolvedPin = {
  position: Position;
  areaLabel: string;
  address: string;
};

function formatCoordinates(position: Position): string {
  return `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}`;
}

function mapHref(position: Position): string {
  return `https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`;
}

function LocationPinSheet({
  pin,
  nested,
  posting,
  errorMessage,
  onClose,
  onPost,
}: {
  pin: ResolvedPin;
  nested: boolean;
  posting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onPost: () => void;
}) {
  const colors = useColors();
  const address = pin.address.trim();
  const showAddress = address.length > 0 && address !== pin.areaLabel;

  return (
    <VaulSheet
      open
      nested={nested}
      elevated
      dismissible={!posting}
      onClose={onClose}
      contentClassName="pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-col gap-5">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-active-soft">
          <IonIcon icon={ionIcons['location-outline']} size={28} color={colors.active} />
        </span>

        <div className="flex flex-col gap-2">
          <Drawer.Title className="text-2xl font-bold leading-8 text-ink">Your location</Drawer.Title>
          <Drawer.Description className="text-base leading-6 text-muted">
            This is the pin that will be attached to your post.
          </Drawer.Description>
        </div>

        <div className="rounded-2xl border border-hairline bg-surface px-4 py-3">
          <p className="text-base font-semibold text-ink">{pin.areaLabel}</p>
          {showAddress ? <p className="mt-0.5 text-sm leading-5 text-muted">{address}</p> : null}
          <p className="mt-2 text-sm text-muted">{formatCoordinates(pin.position)}</p>
          <a
            href={mapHref(pin.position)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-sm font-semibold text-active"
          >
            View on map
          </a>
        </div>

        {errorMessage && !posting ? (
          <p className="text-sm leading-5 text-warning">{errorMessage}</p>
        ) : null}

        <Button
          label={posting ? 'Posting…' : 'Post with this location'}
          variant="active"
          size="lg"
          loading={posting}
          disabled={posting}
          onClick={onPost}
        />
      </div>
    </VaulSheet>
  );
}

/** Nested sheet inside the create composer Vaul drawer (`nested` required). */
export function RequestLocationModal({
  open,
  onClose,
  loading,
  errorMessage,
  savedPlaces = [],
  savedPlacesLoading = false,
  saveForFuture = false,
  onSaveForFutureChange,
  showSaveForFuture = true,
  title = 'Where do you need help?',
  body = 'Pick a saved place or share your current location. Others only see a rough area until you choose someone.',
  onSelectSavedPlace,
  onShareLocation,
  onUseResolvedLocation,
  actionsDisabled = false,
  nested = true,
}: {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  /** Blocks another share or saved place without showing a spinner. */
  actionsDisabled?: boolean;
  errorMessage: string | null;
  savedPlaces?: SavedLocation[];
  savedPlacesLoading?: boolean;
  saveForFuture?: boolean;
  onSaveForFutureChange?: (value: boolean) => void;
  showSaveForFuture?: boolean;
  title?: string;
  body?: string;
  onSelectSavedPlace: (place: SavedLocation) => void;
  /** Immediate share. Used when the pin is not reviewed first (respond). */
  onShareLocation?: () => void;
  /**
   * Create flows (request, project, gist). Share location and Not now review the pin
   * before anything is posted. Respond leaves this unset and shares immediately.
   */
  onUseResolvedLocation?: (position: Position, locationLabel: string) => Promise<boolean>;
  nested?: boolean;
}) {
  const colors = useColors();
  const hasSavedPlaces = savedPlaces.length > 0;
  const reviewsPin = Boolean(onUseResolvedLocation);
  const [comfortOpen, setComfortOpen] = useState(false);
  const [preview, setPreview] = useState<ResolvedPin | null>(null);
  const [resolving, setResolving] = useState<'exact' | 'nearby' | null>(null);
  const [posting, setPosting] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const previewRef = useRef<ResolvedPin | null>(null);
  previewRef.current = preview;

  const busy = loading || resolving !== null || posting || actionsDisabled;

  async function showPin(position: Position) {
    const resolved = await resolveLocationPreview(position);
    if (!resolved) {
      setResolveError(
        'We got your position but could not name the area. Try again or pick a saved place.',
      );
      return;
    }
    setResolveError(null);
    setPreview({
      position,
      areaLabel: resolved.areaLabel,
      address: resolved.address,
    });
  }

  function shareExactLocation() {
    if (!reviewsPin) {
      onShareLocation?.();
      return;
    }
    if (busy) return;
    const positionRequest = requestPosition({ fresh: true });
    setResolving('exact');
    setResolveError(null);
    void (async () => {
      try {
        const result = await positionRequest;
        if (!result.ok) {
          setResolveError(
            positionErrorMessage(result, 'Turn it on in browser settings to continue.'),
          );
          return;
        }
        await showPin(result.position);
      } catch {
        setResolveError('Could not get your location. Try again.');
      } finally {
        setResolving(null);
      }
    })();
  }

  function declineShare() {
    if (busy) return;
    if (!reviewsPin) {
      onClose();
      return;
    }
    setResolveError(null);
    onClose();
    setComfortOpen(true);
  }

  function chooseNearby() {
    if (busy) return;
    const positionRequest = requestPosition({ fresh: true });
    setResolving('nearby');
    setResolveError(null);
    void (async () => {
      try {
        const result = await positionRequest;
        if (!result.ok) {
          setResolveError(
            positionErrorMessage(result, 'Turn it on in browser settings to continue.'),
          );
          return;
        }
        await showPin(offsetPositionNearby(result.position));
      } catch {
        setResolveError('Could not get your location. Try again.');
      } finally {
        setResolving(null);
      }
    })();
  }

  function dismissPreview() {
    if (posting) return;
    setPreview(null);
  }

  async function postWithPreview() {
    if (!preview || !onUseResolvedLocation || posting) return;
    setPosting(true);
    try {
      const posted = await onUseResolvedLocation(preview.position, preview.areaLabel);
      if (posted) {
        setPreview(null);
        setComfortOpen(false);
        setResolveError(null);
      }
    } finally {
      setPosting(false);
    }
  }

  const pickerError = resolveError ?? errorMessage;
  const comfortError = resolving === 'nearby' ? null : resolveError;

  return (
    <>
      <VaulSheet
        open={open}
        onClose={() => {
          if (previewRef.current) return;
          onClose();
        }}
        nested={nested}
        dismissible={!busy}
        contentClassName="pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex flex-col gap-5">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-active-soft">
            <IonIcon icon={ionIcons['location-outline']} size={28} color={colors.active} />
          </span>

          <div className="flex flex-col gap-2">
            <Drawer.Title className="text-2xl font-bold leading-8 text-ink">{title}</Drawer.Title>
            <Drawer.Description className="text-base leading-6 text-muted">{body}</Drawer.Description>
          </div>

          {hasSavedPlaces ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Saved places</p>
              {savedPlaces.map((place) => (
                <button
                  key={place.saved_location_id}
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectSavedPlace(place)}
                  className="rounded-2xl border border-hairline bg-surface px-4 py-3 text-left active:opacity-90 disabled:opacity-50"
                >
                  <p className="text-base font-semibold text-ink">{savedLocationDisplayTitle(place)}</p>
                  {place.alias ? (
                    <p className="mt-0.5 text-sm text-muted">
                      {formatCoarseLocationLabel(place.location_label)}
                    </p>
                  ) : null}
                </button>
              ))}
            </div>
          ) : savedPlacesLoading ? (
            <p className="text-sm text-muted">Loading saved places…</p>
          ) : null}

          {showSaveForFuture ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSaveForFutureChange?.(!saveForFuture)}
              className="flex flex-row items-center gap-3 py-1 text-left active:opacity-90 disabled:opacity-50"
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded border ${
                  saveForFuture ? 'border-active bg-active' : 'border-hairline bg-elevated'
                }`}
              >
                {saveForFuture ? <span className="text-xs font-bold text-elevated">✓</span> : null}
              </span>
              <span className="flex-1 text-sm text-ink">Save for future posts</span>
            </button>
          ) : null}

          {pickerError && resolving !== 'exact' && !loading ? (
            <p className="text-sm leading-5 text-warning">{pickerError}</p>
          ) : null}

          <div className="flex flex-col gap-3">
            <Button
              label={resolving === 'exact' || loading ? 'Getting location…' : 'Share location'}
              variant="active"
              size="lg"
              loading={resolving === 'exact' || loading}
              disabled={busy}
              icon="navigate-outline"
              onClick={shareExactLocation}
            />
            <Button label="Not now" variant="ghost" onClick={declineShare} disabled={busy} />
          </div>
        </div>

        {preview && open ? (
          <LocationPinSheet
            pin={preview}
            nested
            posting={posting || actionsDisabled}
            errorMessage={errorMessage}
            onClose={dismissPreview}
            onPost={() => void postWithPreview()}
          />
        ) : null}
      </VaulSheet>

      {reviewsPin ? (
        <VaulSheet
          open={comfortOpen}
          onClose={() => {
            if (previewRef.current) return;
            setComfortOpen(false);
            setResolveError(null);
          }}
          nested={false}
          elevated
          dismissible={resolving !== 'nearby' && !posting}
          contentClassName="pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex flex-col gap-5">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-active-soft">
              <IonIcon icon={ionIcons['location-outline']} size={28} color={colors.active} />
            </span>

            <div className="flex flex-col gap-2">
              <Drawer.Title className="text-2xl font-bold leading-8 text-ink">That&apos;s okay</Drawer.Title>
              <Drawer.Description className="text-base leading-6 text-muted">
                We won&apos;t use your exact location. We&apos;ll set your location a short distance away,
                so your exact location is not attached to your post.
              </Drawer.Description>
            </div>

            {comfortError ? <p className="text-sm leading-5 text-warning">{comfortError}</p> : null}

            <div className="flex justify-center">
              <ActiveBarButton
                label="Much better"
                loading={resolving === 'nearby'}
                disabled={resolving === 'nearby' || posting}
                onClick={chooseNearby}
                className="w-auto rounded-full px-8 shadow-raised"
              />
            </div>
          </div>

          {preview && comfortOpen ? (
            <LocationPinSheet
              pin={preview}
              nested
              posting={posting || actionsDisabled}
              errorMessage={errorMessage}
              onClose={dismissPreview}
              onPost={() => void postWithPreview()}
            />
          ) : null}
        </VaulSheet>
      ) : null}
    </>
  );
}
