'use client';

import type { RefObject } from 'react';

import { IconButton } from '@/components/ui/IconButton';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function GistEditorLinkSheet({
  open,
  url,
  name,
  urlInputRef,
  canApply,
  canRemove,
  onUrlChange,
  onNameChange,
  onCancel,
  onApply,
  onRemove,
  onClearName,
}: {
  open: boolean;
  url: string;
  name: string;
  urlInputRef: RefObject<HTMLTextAreaElement | null>;
  canApply: boolean;
  canRemove: boolean;
  onUrlChange: (value: string) => void;
  onNameChange: (value: string) => void;
  onCancel: () => void;
  onApply: () => void;
  onRemove: () => void;
  onClearName: () => void;
}) {
  const colors = useColors();

  return (
    <VaulSheet open={open} onClose={onCancel} elevated>
      <div className="flex flex-col gap-5 pb-2">
        <header className="relative flex min-h-10 flex-row items-center justify-center">
          <div className="absolute left-0 top-0">
            <IconButton
              icon="close"
              variant="surface"
              accessibilityLabel="Cancel"
              onClick={onCancel}
              size={40}
              iconSize={22}
            />
          </div>
          <h2 className="text-lg font-bold text-ink">Add Link</h2>
          <div className="absolute right-0 top-0">
            <button
              type="button"
              disabled={!canApply}
              aria-label="Apply link"
              onClick={onApply}
              className={cn(
                'inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-70 disabled:opacity-40',
                canApply ? 'bg-active-soft' : 'bg-surface',
              )}
            >
              <IonIcon
                icon={ionIcons.checkmark}
                size={22}
                color={canApply ? colors.active : colors.subtle}
              />
            </button>
          </div>
        </header>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-muted">Link To</span>
          <textarea
            ref={urlInputRef}
            rows={3}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            value={url}
            onChange={(event) => onUrlChange(event.target.value)}
            placeholder="Enter a URL"
            className="block min-h-24 w-full resize-none rounded-2xl bg-surface px-4 py-3 text-left text-base leading-normal text-ink outline-none placeholder:text-subtle"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-muted">Name</span>
          <div className="relative">
            <input
              type="text"
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              placeholder="Link text"
              className="w-full rounded-2xl bg-surface py-3 pl-4 pr-12 text-base text-ink outline-none placeholder:text-subtle"
            />
            {name.length > 0 ? (
              <div className="absolute right-2 top-1/2 -translate-y-1/2">
                <IconButton
                  icon="close-circle-outline"
                  accessibilityLabel="Clear name"
                  onClick={onClearName}
                  size={32}
                  iconSize={20}
                />
              </div>
            ) : null}
          </div>
        </div>

        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="py-2 text-center text-base font-semibold text-danger active:opacity-80"
          >
            Remove Link
          </button>
        ) : null}
      </div>
    </VaulSheet>
  );
}