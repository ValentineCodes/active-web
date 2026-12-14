'use client';

import {
  GIST_POST_FEEL_EMOJI,
  GIST_POST_FEELS,
  gistPostFeelLabel,
  type GistPostFeel,
} from '@/features/gist/gist-post-feel';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

function GistPostFeelReactionGlyph({ feel }: { feel: GistPostFeel }) {
  const colors = useColors();
  if (feel === 'info') {
    return (
      <IonIcon icon={ionIcons['information-circle-outline']} size={30} color={colors.info} />
    );
  }
  return <span aria-hidden>{GIST_POST_FEEL_EMOJI[feel]}</span>;
}

export function GistPostFeelSheet({
  open,
  selectedFeel,
  onSelectFeel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  selectedFeel: GistPostFeel;
  onSelectFeel: (feel: GistPostFeel) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <VaulSheet open={open} onClose={onClose} elevated>
      <div className="flex flex-col gap-5 pb-2">
        <h2 className="px-1 text-center text-xl font-bold leading-snug text-ink">
          How should people feel about this gist?
        </h2>
        <div
          className="flex w-full flex-row items-center justify-between gap-1 px-1"
          role="radiogroup"
          aria-label="Gist reaction"
        >
          {GIST_POST_FEELS.map((feel) => {
            const selected = feel === selectedFeel;
            return (
              <button
                key={feel}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={gistPostFeelLabel(feel)}
                onClick={() => onSelectFeel(feel)}
                className={cn(
                  'flex h-14 min-w-0 flex-1 max-w-14 items-center justify-center rounded-2xl text-3xl active:opacity-80',
                  selected ? 'bg-active-soft ring-2 ring-active/35' : 'bg-surface',
                )}
              >
                <GistPostFeelReactionGlyph feel={feel} />
              </button>
            );
          })}
        </div>
        <Button label="Post" variant="active" size="lg" corner="2xl" onClick={onConfirm} />
      </div>
    </VaulSheet>
  );
}

export { DEFAULT_GIST_POST_FEEL } from '@/features/gist/gist-post-feel';