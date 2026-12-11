'use client';

import { useState } from 'react';

import { ProfileServicesPickerSkeleton } from '@/components/ui/content-skeletons';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { MAX_PROFILE_TAG_INTERESTS } from '@/features/notifications/tag-interests';
import { useServiceTagSearch, type RequestTag } from '@/features/requests/tags';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

/** Chip row (~36px) × 4 rows + gap-2 (8px) between rows. */
const SERVICE_LIST_HEIGHT_PX = 168;

type ProfileTagInterestPickerProps = {
  selected: RequestTag[];
  onChange: (next: RequestTag[]) => void;
  disabled?: boolean;
};

export function ProfileTagInterestPicker({
  selected,
  onChange,
  disabled,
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
    <div className="flex flex-col gap-4">
      {selected.length > 0 ? (
        <div className="flex flex-row flex-wrap gap-2">
            {selected.map((tag) => (
              <div
                key={tag.id}
                className="flex flex-row items-center gap-1 rounded-full bg-active py-2 pl-3 pr-1"
              >
                <span className="text-sm font-semibold text-on-brand">{tag.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${tag.name}`}
                  disabled={disabled}
                  onClick={() => removeService(tag.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-full active:opacity-80 disabled:opacity-50"
                >
                  <IonIcon icon={ionIcons.close} size={18} color={colors.onBrand} />
                </button>
              </div>
            ))}
        </div>
      ) : null}

      <input
        type="search"
        aria-label="Search services"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="what do you do?"
        autoCapitalize="off"
        autoCorrect="off"
        disabled={disabled || atLimit}
        className="rounded-2xl bg-surface px-4 py-4 text-base text-ink outline-none placeholder:text-subtle disabled:opacity-50"
      />

      {atLimit ? (
        <p className="text-sm text-muted">
          You&apos;ve added {MAX_PROFILE_TAG_INTERESTS} services. Remove one to choose a different
          service.
        </p>
      ) : null}

      {tags.isPending ? (
        <ProfileServicesPickerSkeleton />
      ) : tags.isError ? (
        <p className="text-sm text-warning">Could not load services.</p>
      ) : trimmedQuery && results.length === 0 ? (
        <p className="text-sm text-muted">No matching services.</p>
      ) : atLimit ? null : (
        <div
          className="overflow-x-auto overflow-y-hidden [-webkit-overflow-scrolling:touch]"
          style={{ height: SERVICE_LIST_HEIGHT_PX }}
        >
          <div
            className="flex w-max flex-col flex-wrap content-start gap-2"
            style={{ height: SERVICE_LIST_HEIGHT_PX }}
          >
            {results.map((tag) => (
              <button
                key={tag.id}
                type="button"
                disabled={disabled}
                onClick={() => addService(tag)}
                className={cn(
                  'shrink-0 rounded-full border border-hairline bg-elevated px-3 py-2 text-sm font-medium text-ink active:opacity-90',
                  disabled && 'opacity-50',
                )}
              >
                {tag.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}