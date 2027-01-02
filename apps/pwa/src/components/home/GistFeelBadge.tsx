'use client';

import { gistPostFeelLabel, type GistPostFeel } from '@/features/gist/gist-post-feel';
import { GistPostFeelGlyph } from '@/components/gist/GistPostFeelGlyph';
import { useColors } from '@/theme/ThemeProvider';

/** The gist's feel on home feed cards: just the emoji, large. */
export function GistFeelBadge({
  feel,
  size = 60,
  onMedia = false,
}: {
  feel: GistPostFeel;
  size?: number;
  /** White bulb on photos / video; warning colour on the text-only gist atmosphere. */
  onMedia?: boolean;
}) {
  const colors = useColors();

  return (
    <span
      role="img"
      aria-label={`${gistPostFeelLabel(feel)} gist`}
      // The card's text lets taps through to "open gist"; the emoji takes its own, to replay.
      className="pointer-events-auto inline-flex w-fit self-start"
    >
      <GistPostFeelGlyph
        feel={feel}
        size={size}
        infoIconColor={onMedia ? '#ffffff' : colors.warning}
      />
    </span>
  );
}
