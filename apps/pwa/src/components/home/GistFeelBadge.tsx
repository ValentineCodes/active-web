'use client';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { GistPostFeelGlyph } from '@/components/gist/GistPostFeelGlyph';
import { useColors } from '@/theme/ThemeProvider';

/** Feel glyph + GIST label pill for home feed cards (matches request amount pill). */
export function GistFeelBadge({
  feel,
  size = 20,
}: {
  feel: GistPostFeel;
  size?: number;
}) {
  const colors = useColors();
  return (
    <span className="inline-flex w-fit self-start items-center gap-1.5 rounded-full bg-active py-1 pl-1 pr-2 text-sm font-bold text-on-brand">
      <GistPostFeelGlyph feel={feel} size={size} infoIconColor={colors.onBrand} />
      GIST
    </span>
  );
}