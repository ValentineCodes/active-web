'use client';

import { useState } from 'react';
import { useRouter } from '@/lib/navigation';

import { FlowScreen } from '@/components/layout/FlowScreen';
import { ProfileItemRemoveSheet } from '@/components/profile/ProfileItemRemoveSheet';
import { SavedItemCard } from '@/components/profile/SavedItemCard';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { TextField } from '@/components/ui/TextField';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import { ListRowsSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  MAX_SAVED_LOCATIONS,
  isSameSavedPlace,
  savedLocationDisplayTitle,
  savedLocationPosition,
  useDeleteSavedLocation,
  useMySavedLocations,
  useUpsertSavedLocation,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import { sharedLocationMapsUrl } from '@/features/requests/conversation-shared-location';
import { cn } from '@/lib/cn';
import { formatCoarseLocationLabel } from '@/lib/format';
import { positionErrorMessage, requestPosition, suggestAreaLabel, type Position, type PositionResult } from '@/lib/geolocation';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { toUserMessage } from '@/lib/supabase/errors';
import { useColors } from '@/theme/ThemeProvider';
import { toast } from 'sonner';

const SAVE_PLACE_SETTINGS_HINT = 'Allow location in your browser to save a place.';

export function SavedLocationsPage() {
  const router = useRouter();
  const saved = useMySavedLocations();
  const upsert = useUpsertSavedLocation();
  const remove = useDeleteSavedLocation();
  const [adding, setAdding] = useState(false);
  const [addLocationError, setAddLocationError] = useState<Extract<PositionResult, { ok: false }> | null>(
    null,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [pendingRemove, setPendingRemove] = useState<SavedLocation | null>(null);
  const [pendingPlace, setPendingPlace] = useState<{ label: string; position: Position } | null>(null);
  const colors = useColors();

  const startEditAlias = (row: SavedLocation) => {
    setEditingId(row.saved_location_id);
    setAliasDraft(row.alias ?? '');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setAliasDraft('');
  };

  const saveAlias = async (row: SavedLocation) => {
    try {
      await upsert.mutateAsync({
        savedLocationId: row.saved_location_id,
        alias: aliasDraft.trim() || null,
        locationLabel: row.location_label,
        position: savedLocationPosition(row),
        isDefault: row.is_default,
      });
      cancelEdit();
      toast.success('Place updated');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update place.');
    }
  };

  const confirmRemove = () => {
    if (!pendingRemove) return;
    void remove.mutateAsync(pendingRemove.saved_location_id).then(
      () => {
        if (editingId === pendingRemove.saved_location_id) cancelEdit();
        setPendingRemove(null);
        toast.success('Place removed');
      },
      (error) => toast.error(toUserMessage(error)),
    );
  };

  const setDefault = async (row: SavedLocation) => {
    try {
      await upsert.mutateAsync({
        savedLocationId: row.saved_location_id,
        alias: row.alias,
        locationLabel: row.location_label,
        position: savedLocationPosition(row),
        isDefault: true,
      });
      toast.success('Default place updated');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update default.');
    }
  };

  const addCurrentLocation = async () => {
    if ((saved.data?.length ?? 0) >= MAX_SAVED_LOCATIONS) {
      toast.warning(`You can save up to ${MAX_SAVED_LOCATIONS} places.`);
      return;
    }

    setAdding(true);
    setAddLocationError(null);

    const result = await requestPosition({ fresh: true });
    if (!result.ok) {
      setAddLocationError(result);
      setAdding(false);
      return;
    }

    const suggestion = await suggestAreaLabel(result.position);
    setAddLocationError(null);
    setPendingPlace({
      label: suggestion?.trim() || 'My location',
      position: result.position,
    });
    setAdding(false);
  };

  const confirmAddPlace = async () => {
    if (!pendingPlace) return;
    const alreadySaved = (saved.data ?? []).some((row) =>
      isSameSavedPlace(savedLocationPosition(row), pendingPlace.position),
    );
    if (alreadySaved) {
      toast.error('This place is already saved.');
      return;
    }
    try {
      await upsert.mutateAsync({
        locationLabel: pendingPlace.label,
        position: pendingPlace.position,
      });
      setPendingPlace(null);
      toast.success('Place saved');
    } catch (error) {
      toast.error(toUserMessage(error));
    }
  };

  if (showQuerySkeleton(saved)) {
    return (
      <FlowScreen title="Saved places" onBack={() => router.back()}>
        <ListRowsSkeleton count={4} />
      </FlowScreen>
    );
  }

  if (saved.isError) {
    return (
      <FlowScreen title="Saved places" onBack={() => router.back()}>
        <InlineError error={saved.error} onRetry={() => void saved.refetch()} />
      </FlowScreen>
    );
  }

  const rows = saved.data ?? [];
  const atLimit = rows.length >= MAX_SAVED_LOCATIONS;
  const busy = upsert.isPending || remove.isPending;

  return (
    <FlowScreen
      title="Saved places"
      onBack={() => router.back()}
      bodyClassName="flex flex-col gap-5"
      right={
        <button
          type="button"
          disabled={atLimit || adding || pendingPlace !== null}
          onClick={() => void addCurrentLocation()}
          className={cn(
            'shrink-0 text-base font-semibold active:opacity-80 disabled:opacity-100',
            atLimit || adding || pendingPlace !== null ? 'text-muted' : 'text-active',
          )}
        >
          {adding ? 'Adding…' : 'Add'}
        </button>
      }
    >
      {rows.length > 0 ? (
        <p className="text-sm font-medium text-subtle">
          {rows.length} of {MAX_SAVED_LOCATIONS} places
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          layout="list"
          icon="location-outline"
          title="No saved places yet"
          message="Save a place when you post, or add your current location here."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const editing = editingId === row.saved_location_id;
            const savingAlias =
              editing && upsert.isPending && upsert.variables?.savedLocationId === row.saved_location_id;
            const settingThis =
              !editing &&
              upsert.isPending &&
              upsert.variables?.savedLocationId === row.saved_location_id &&
              upsert.variables?.isDefault === true;
            const actions: {
              label: string;
              onClick: () => void;
              tone?: 'ink' | 'active' | 'danger';
              disabled?: boolean;
            }[] = editing
              ? [
                  { label: 'Cancel', tone: 'ink', disabled: savingAlias, onClick: cancelEdit },
                  {
                    label: savingAlias ? 'Saving…' : 'Save',
                    tone: 'active',
                    disabled: savingAlias,
                    onClick: () => void saveAlias(row),
                  },
                ]
              : [
                  { label: 'Rename', disabled: busy, onClick: () => startEditAlias(row) },
                  ...(!row.is_default
                    ? [
                        {
                          label: settingThis ? 'Updating…' : 'Set default',
                          tone: 'active' as const,
                          disabled: busy,
                          onClick: () => void setDefault(row),
                        },
                      ]
                    : []),
                  {
                    label: 'Remove',
                    tone: 'danger',
                    disabled: busy,
                    onClick: () => setPendingRemove(row),
                  },
                ];

            return (
              <li key={row.saved_location_id}>
                <SavedItemCard
                  icon="location-outline"
                  title={savedLocationDisplayTitle(row)}
                  subtitle={row.alias ? formatCoarseLocationLabel(row.location_label) : undefined}
                  isDefault={row.is_default}
                  mapHref={editing ? undefined : sharedLocationMapsUrl(savedLocationPosition(row))}
                  actions={actions}
                >
                  {editing ? (
                    <TextField
                      label="Name"
                      value={aliasDraft}
                      autoFocus
                      onChange={(event) => setAliasDraft(event.target.value)}
                      placeholder="Home, office…"
                    />
                  ) : null}
                </SavedItemCard>
              </li>
            );
          })}
        </ul>
      )}

      {addLocationError ? (
        <div className="rounded-2xl bg-warning-soft p-4">
          <p className="text-sm leading-5 text-warning">
            {positionErrorMessage(addLocationError, SAVE_PLACE_SETTINGS_HINT)}
          </p>
        </div>
      ) : null}

      {atLimit ? (
        <p className="text-center text-sm text-muted">
          You can save up to {MAX_SAVED_LOCATIONS} places. Remove one to add another.
        </p>
      ) : null}

      <VaulSheet
        open={pendingPlace !== null}
        onClose={() => {
          if (!upsert.isPending) setPendingPlace(null);
        }}
        dismissible={!upsert.isPending}
        elevated
        className="mx-0 max-w-none rounded-t-3xl"
        footer={
          <div className="flex flex-row gap-2">
            <Button
              label="Cancel"
              variant="ghost"
              className="flex-1"
              disabled={upsert.isPending}
              onClick={() => setPendingPlace(null)}
            />
            <Button
              label="Save"
              variant="active"
              className="flex-1"
              loading={upsert.isPending}
              onClick={() => void confirmAddPlace()}
            />
          </div>
        }
      >
        {pendingPlace ? (
          <div className="flex flex-row items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-ink">{pendingPlace.label}</p>
              <p className="mt-1 text-sm tabular-nums text-muted">
                {pendingPlace.position.latitude.toFixed(5)}, {pendingPlace.position.longitude.toFixed(5)}
              </p>
            </div>
            <a
              href={sharedLocationMapsUrl(pendingPlace.position)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open in Maps"
              className="flex h-10 w-10 shrink-0 items-center justify-center active:opacity-70"
            >
              <IonIcon icon={ionIcons['navigate-outline']} size={20} color={colors.active} />
            </a>
          </div>
        ) : null}
      </VaulSheet>

      <ProfileItemRemoveSheet
        open={pendingRemove !== null}
        title="Remove saved place?"
        description={
          pendingRemove
            ? `“${savedLocationDisplayTitle(pendingRemove)}” will no longer appear when you post.`
            : ''
        }
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setPendingRemove(null);
        }}
        onConfirm={confirmRemove}
      />
    </FlowScreen>
  );
}
