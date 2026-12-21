'use client';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { GistPostFeelGlyph } from '@/components/gist/GistPostFeelGlyph';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

/** Feel glyph + GIST label pill for home feed cards (liquid glass over media or canvas). */
export function GistFeelBadge({
  feel,
  size = 20,
  onMedia = false,
}: {
  feel: GistPostFeel;
  size?: number;
  /** White scrim copy on photos / video; ink on text-only gist atmosphere. */
  onMedia?: boolean;
}) {
  const colors = useColors();
  const infoIconColor = onMedia ? '#ffffff' : colors.warning;
  // Emoji glyphs render larger than the outline info icon at the same px size.
  const emojiSize = Math.round(size * 0.8);

  return (
    <span
      className={cn(
        'home-feed-gist-feel-glass inline-flex w-fit self-start items-center gap-1.5 py-1 pl-1 pr-2 text-sm font-bold',
        onMedia ? 'home-feed-gist-feel-glass--on-media text-white' : 'home-feed-gist-feel-glass--on-canvas text-ink',
      )}
    >
      <GistPostFeelGlyph
        feel={feel}
        size={size}
        emojiSize={emojiSize}
        infoIconColor={infoIconColor}
      />
      GIST
    </span>
  );
}