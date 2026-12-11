import { useState, type ComponentRef, type RefObject } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ProfileServicesPickerSkeleton } from '@/components/ui/content-skeletons';
import { MAX_PROFILE_TAG_INTERESTS } from '@/features/notifications/tag-interests';
import { useServiceTagSearch, type RequestTag } from '@/features/requests/tags';
import { cn } from '@/lib/cn';
import { poppinsInputTypography } from '@/theme/fonts';
import { useColors } from '@/theme';

const searchTypography = poppinsInputTypography('regular', 'base');

/** Chip row (~36px) × 4 rows + gap-2 (8px) between rows. */
const SERVICE_LIST_HEIGHT = 168;

type ProfileTagInterestPickerProps = {
  selected: RequestTag[];
  onChange: (next: RequestTag[]) => void;
  disabled?: boolean;
  searchAnchorRef?: RefObject<ComponentRef<typeof View> | null>;
  onSearchFocus?: () => void;
  onSearchBlur?: () => void;
};

export function ProfileTagInterestPicker({
  selected,
  onChange,
  disabled,
  searchAnchorRef,
  onSearchFocus,
  onSearchBlur,
}: ProfileTagInterestPickerProps) {
  const colors = useColors();
  const [query, setQuery] = useState('');
  const trimmedQuery = query.trim();
  const tags = useServiceTagSearch(query);

  const selectedIds = new Set(selected.map((tag) => tag.id));
  const atLimit = selected.length >= MAX_PROFILE_TAG_INTERESTS;

  const setSelected = (next: RequestTag[]) => {
    onChange(next.slice(0, MAX_PROFILE_TAG_INTERESTS));
  };

  const removeService = (tagId: string) => {
    if (disabled) return;
    setSelected(selected.filter((item) => item.id !== tagId));
  };

  const addService = (tag: RequestTag) => {
    if (disabled || atLimit || selectedIds.has(tag.id)) return;
    setSelected([...selected, tag]);
    setQuery('');
  };

  const results = tags.data.filter((tag) => !selectedIds.has(tag.id));

  return (
    <View className="gap-4">
      {selected.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
            {selected.map((tag) => (
              <View
                key={tag.id}
                className="flex-row items-center gap-1 rounded-full bg-active py-2 pl-3 pr-2"
              >
                <Text className="text-sm font-semibold text-on-brand">{tag.name}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${tag.name}`}
                  accessibilityState={{ disabled }}
                  hitSlop={8}
                  disabled={disabled}
                  onPress={() => removeService(tag.id)}
                  className="h-7 w-7 items-center justify-center rounded-full active:opacity-80"
                >
                  <Ionicons name="close" size={18} color={colors.onBrand} />
                </Pressable>
              </View>
            ))}
        </View>
      ) : null}

      <View ref={searchAnchorRef} collapsable={false}>
        <TextInput
          accessibilityLabel="Search services"
          value={query}
          onChangeText={setQuery}
          onFocus={onSearchFocus}
          onBlur={onSearchBlur}
          placeholder="what do you do?"
          placeholderTextColor={colors.subtle}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!disabled && !atLimit}
          className="rounded-2xl bg-surface px-4 py-4 text-ink"
          style={searchTypography}
        />
      </View>

      {atLimit ? (
        <Text className="text-sm text-muted">
          You&apos;ve added {MAX_PROFILE_TAG_INTERESTS} services. Remove one to choose a different
          service.
        </Text>
      ) : null}

      {tags.isPending ? (
        <ProfileServicesPickerSkeleton />
      ) : tags.isError ? (
        <Text className="text-sm text-warning">Could not load services.</Text>
      ) : trimmedQuery && results.length === 0 ? (
        <Text className="text-sm text-muted">No matching services.</Text>
      ) : atLimit ? null : (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          style={{ height: SERVICE_LIST_HEIGHT }}
          contentContainerStyle={{ height: SERVICE_LIST_HEIGHT }}
        >
          <View
            className="flex-col flex-wrap gap-2"
            style={{ height: SERVICE_LIST_HEIGHT, alignContent: 'flex-start' }}
          >
            {results.map((tag) => (
              <Pressable
                key={tag.id}
                accessibilityRole="button"
                accessibilityLabel={`Add ${tag.name}`}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => addService(tag)}
                className={cn(
                  'shrink-0 rounded-full border border-hairline bg-elevated px-3 py-2 active:opacity-90',
                  disabled && 'opacity-50',
                )}
              >
                <Text className="text-sm font-medium text-ink">{tag.name}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}