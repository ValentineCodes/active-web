'use client';

import {
  GIST_POST_FEEL_EMOJI,
  type GistPostFeel,
} from '@/features/gist/gist-post-feel';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function GistPostFeelGlyph({
  feel,
  size = 30,
  emojiSize,
  className,
  infoIconColor,
}: {
  feel: GistPostFeel;
  size?: number;
  /** When set, emoji feels render at this px size inside the `size` box (info icon unchanged). */
  emojiSize?: number;
  className?: string;
  infoIconColor?: string;
}) {
  const colors = useColors();
  if (feel === 'info') {
    return (
      <IonIcon
        icon={ionIcons['information-circle-outline']}
        size={size}
        color={infoIconColor ?? colors.info}
        className={cn('m-0 p-0 leading-none', className)}
      />
    );
  }
  const feelFontSize = emojiSize ?? size;
  return (
    <span
      aria-hidden
      className={cn(
        'm-0 inline-flex shrink-0 items-center justify-center p-0 leading-none',
        className,
      )}
      style={emojiSize != null ? { width: size, height: size, fontSize: feelFontSize } : { fontSize: feelFontSize }}
    >
      {GIST_POST_FEEL_EMOJI[feel]}
    </span>
  );
}