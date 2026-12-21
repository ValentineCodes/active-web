import { useCallback, useState } from 'react';
import { Alert, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Header } from '@/components/ui/Header';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { ListRowsSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState } from '@/components/ui/StateView';
import { SavedItemCard } from '@/components/profile/SavedItemCard';
import { useQueryErrorToast } from '@/lib/query/use-query-error-toast';
import {
  isSameSavedPlace,
  MAX_SAVED_LOCATIONS,
  savedLocationDisplayTitle,
  savedLocationPosition,
  useDeleteSavedLocation,
  useMySavedLocations,
  useUpsertSavedLocation,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import { cn } from '@/lib/cn';
import { formatCoarseLocationLabel } from '@/lib/format';
import {
  positionErrorMessage,
  requestPosition,
  suggestAreaLabel,
  type Position,
  type PositionResult,
} from '@/lib/location';
import { usePullToRefresh } from '@/lib/query/use-pull-to-refresh';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';
import { useColors } from '@/theme';

const SAVE_PLACE_SETTINGS_HINT = 'Turn it on in Settings to save a place.';

function openCoordinatesInMaps(latitude: number, longitude: number, label: string) {
  const url = Platform.select({
    ios: `maps://?ll=${latitude},${longitude}&q=${encodeURIComponent(label)}`,
    android: `geo:${latitude},${longitude}?q=${latitude},${longitude}(${encodeURIComponent(label)})`,
    default: `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`,
  });
  if (url) void Linking.openURL(url);
}

function openSavedPlaceInMaps(row: SavedLocation) {
  const { latitude, longitude } = savedLocationPosition(row);
  openCoordinatesInMaps(latitude, longitude, savedLocationDisplayTitle(row));
}

export default function SavedLocationsScreen() {
  const saved = useMySavedLocations();
  useQueryErrorToast(saved);
  const upsert = useUpsertSavedLocation();
  const remove = useDeleteSavedLocation();
  const [adding, setAdding] = useState(false);
  const [addLocationError, setAddLocationError] = useState<Extract<
    PositionResult,
    { ok: false }
  > | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [pendingPlace, setPendingPlace] = useState<{ label: string; position: Position } | null>(null);
  const colors = useColors();

  const onRefresh = useCallback(async () => {
    await saved.refetch();
  }, [saved]);
  const { refreshing, onRefresh: onPullRefresh } = usePullToRefresh(onRefresh);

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
      showAppToast('Place updated');
    } catch (error) {
      showAppToast(error instanceof Error ? error.message : 'Could not update place.', 'warning');
    }
  };

  const confirmDelete = (row: SavedLocation) => {
    Alert.alert(
      'Remove saved place?',
      `“${savedLocationDisplayTitle(row)}” will no longer appear when you post.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            if (editingId === row.saved_location_id) cancelEdit();
            void remove.mutateAsync(row.saved_location_id).then(() => showAppToast('Place removed'));
          },
        },
      ],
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
      showAppToast('Default place updated');
    } catch (error) {
      showAppToast(error instanceof Error ? error.message : 'Could not update default.', 'warning');
    }
  };

  const addCurrentLocation = async () => {
    if ((saved.data?.length ?? 0) >= MAX_SAVED_LOCATIONS) {
      showAppToast(`You can save up to ${MAX_SAVED_LOCATIONS} places.`, 'warning');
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
      showAppToast('This place is already saved.', 'warning');
      return;
    }
    try {
      await upsert.mutateAsync({
        locationLabel: pendingPlace.label,
        position: pendingPlace.position,
      });
      setPendingPlace(null);
      showAppToast('Place saved');
    } catch (error) {
      showAppToast(toUserMessage(error), 'warning');
    }
  };

  if (saved.isPending) {
    return (
      <Screen edges={['top']}>
        <Header title="Saved places" onBack={() => router.back()} />
        <ListRowsSkeleton count={4} />
      </Screen>
    );
  }

  const rows = saved.isError ? [] : (saved.data ?? []);
  const atLimit = rows.length >= MAX_SAVED_LOCATIONS;
  const busy = upsert.isPending || remove.isPending;

  return (
    <Screen edges={['top']}>
      <Header
        title="Saved places"
        className="pl-4 pr-5"
        onBack={() => router.back()}
        right={
          <Pressable
            disabled={atLimit || adding || pendingPlace !== null}
            onPress={() => void addCurrentLocation()}
            accessibilityRole="button"
            accessibilityState={{ disabled: atLimit || adding || pendingPlace !== null }}
          >
            <Text
              className={cn(
                'text-base font-semibold',
                atLimit || adding || pendingPlace !== null ? 'text-muted' : 'text-active',
              )}
            >
              {adding ? 'Adding…' : 'Add'}
            </Text>
          </Pressable>
        }
      />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-5 pb-8 pt-2"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} />}
      >
        {rows.length > 0 ? (
          <Text className="text-sm font-medium text-subtle">
            {rows.length} of {MAX_SAVED_LOCATIONS} places
          </Text>
        ) : null}

        {rows.length === 0 ? (
          <EmptyState
            layout="list"
            icon="location-outline"
            title="No saved places yet"
            message="Save a place when you post, or add your current location here."
          />
        ) : (
          <View className="gap-3">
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
                onPress: () => void;
                tone?: 'ink' | 'active' | 'danger';
                disabled?: boolean;
              }[] = editing
                ? [
                    { label: 'Cancel', tone: 'ink', disabled: Boolean(savingAlias), onPress: cancelEdit },
                    {
                      label: savingAlias ? 'Saving…' : 'Save',
                      tone: 'active',
                      disabled: Boolean(savingAlias),
                      onPress: () => void saveAlias(row),
                    },
                  ]
                : [
                    { label: 'Rename', disabled: busy, onPress: () => startEditAlias(row) },
                    ...(!row.is_default
                      ? [
                          {
                            label: settingThis ? 'Updating…' : 'Set default',
                            tone: 'active' as const,
                            disabled: busy,
                            onPress: () => void setDefault(row),
                          },
                        ]
                      : []),
                    {
                      label: 'Remove',
                      tone: 'danger',
                      disabled: busy,
                      onPress: () => confirmDelete(row),
                    },
                  ];

              return (
                <SavedItemCard
                  key={row.saved_location_id}
                  icon="location-outline"
                  title={savedLocationDisplayTitle(row)}
                  subtitle={row.alias ? formatCoarseLocationLabel(row.location_label) : undefined}
                  isDefault={row.is_default}
                  onOpenMap={editing ? undefined : () => openSavedPlaceInMaps(row)}
                  actions={actions}
                >
                  {editing ? (
                    <TextField
                      label="Name"
                      value={aliasDraft}
                      autoFocus
                      onChangeText={setAliasDraft}
                      placeholder="Home, office…"
                    />
                  ) : null}
                </SavedItemCard>
              );
            })}
          </View>
        )}

        {addLocationError ? (
          <View className="gap-3 rounded-2xl bg-warning-soft p-4">
            <Text className="text-sm leading-5 text-warning">
              {positionErrorMessage(addLocationError, SAVE_PLACE_SETTINGS_HINT)}
            </Text>
            {addLocationError.reason === 'permission-denied' ? (
              <Button
                label="Open settings"
                variant="secondary"
                onPress={() => Linking.openSettings()}
              />
            ) : null}
          </View>
        ) : null}

        {atLimit ? (
          <Text className="text-center text-sm text-muted">
            You can save up to {MAX_SAVED_LOCATIONS} places. Remove one to add another.
          </Text>
        ) : null}
      </ScrollView>

      <Modal
        visible={pendingPlace !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!upsert.isPending) setPendingPlace(null);
        }}
      >
        <Pressable
          className="flex-1 justify-end bg-black/40"
          onPress={() => {
            if (!upsert.isPending) setPendingPlace(null);
          }}
        >
          <Pressable className="gap-4 rounded-t-3xl bg-elevated px-5 pb-8 pt-5" onPress={() => {}}>
            {pendingPlace ? (
              <View className="flex-row items-center gap-3">
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-base font-semibold text-ink">{pendingPlace.label}</Text>
                  <Text className="text-sm text-muted">
                    {pendingPlace.position.latitude.toFixed(5)}, {pendingPlace.position.longitude.toFixed(5)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Open in Maps"
                  onPress={() =>
                    openCoordinatesInMaps(
                      pendingPlace.position.latitude,
                      pendingPlace.position.longitude,
                      pendingPlace.label,
                    )
                  }
                  className="h-10 w-10 items-center justify-center active:opacity-70"
                >
                  <Ionicons name="navigate-outline" size={20} color={colors.active} />
                </Pressable>
              </View>
            ) : null}
            <View className="flex-row gap-2">
              <Button
                label="Cancel"
                variant="ghost"
                className="flex-1"
                disabled={upsert.isPending}
                onPress={() => setPendingPlace(null)}
              />
              <Button
                label="Save"
                variant="active"
                className="flex-1"
                loading={upsert.isPending}
                onPress={() => void confirmAddPlace()}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
