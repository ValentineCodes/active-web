'use client';

import { GistPostFeelGlyph } from '@/components/gist/GistPostFeelGlyph';
import {
  DEFAULT_GIST_POST_FEEL,
  type GistPostFeel,
} from '@/features/gist/gist-post-feel';

const SIZE_PX = { sm: 40, md: 56 } as const;

export function GistGroupMessageAvatar({
  feel,
  size = 'sm',
}: {
  feel?: GistPostFeel | null;
  size?: keyof typeof SIZE_PX;
}) {
  const resolvedFeel = feel ?? DEFAULT_GIST_POST_FEEL;
  const dimension = SIZE_PX[size];
  // Emoji glyphs read larger than the outline info icon at the same px size.
  const emojiSize = Math.round(dimension * 0.8);

  return (
    <span className="inline-flex shrink-0 items-center justify-center leading-none" aria-hidden>
      <GistPostFeelGlyph
        feel={resolvedFeel}
        size={dimension}
        emojiSize={emojiSize}
        className="leading-none"
      />
    </span>
  );
}