'use client';

import {
  GIST_POST_FEEL_EMOJI,
  type GistPostFeel,
} from '@/features/gist/gist-post-feel';
import { AnimatedGistEmoji } from '@/components/gist/AnimatedGistEmoji';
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
  loop,
}: {
  feel: GistPostFeel;
  size?: number;
  /** When set, emoji feels render at this px size inside the `size` box (idea icon unchanged). */
  emojiSize?: number;
  className?: string;
  infoIconColor?: string;
  /** Keep animating, as in the feel picker. */
  loop?: boolean;
}) {
  const colors = useColors();
  const isInfo = feel === 'info';
  // The bulb fills the box; emoji feels may be drawn smaller inside it.
  const glyphSize = isInfo ? size : (emojiSize ?? size);

  return (
    <span
      aria-hidden
      className={cn(
        'm-0 inline-flex shrink-0 items-center justify-center p-0 leading-none',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <AnimatedGistEmoji
        feel={feel}
        size={glyphSize}
        loop={loop}
        fallback={
          isInfo ? (
            <IonIcon
              icon={ionIcons['bulb-outline']}
              size={size}
              color={infoIconColor ?? colors.warning}
              className="m-0 p-0 leading-none"
            />
          ) : (
            <span style={{ fontSize: glyphSize }}>{GIST_POST_FEEL_EMOJI[feel]}</span>
          )
        }
      />
    </span>
  );
}
