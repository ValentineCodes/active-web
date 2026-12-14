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
  className,
  infoIconColor,
}: {
  feel: GistPostFeel;
  size?: number;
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
  return (
    <span
      aria-hidden
      className={cn('m-0 block p-0 leading-none', className)}
      style={{ fontSize: size }}
    >
      {GIST_POST_FEEL_EMOJI[feel]}
    </span>
  );
}