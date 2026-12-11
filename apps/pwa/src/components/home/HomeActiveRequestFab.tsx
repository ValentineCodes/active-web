'use client';

import Link from '@/components/AppLink';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { readAppTabBarInset } from '@/components/ui/tab-bar-insets';
import { useColors } from '@/theme/ThemeProvider';

export function HomeActiveRequestFab({ to, title }: { to: string; title: string }) {
  const colors = useColors();
  const bottom = readAppTabBarInset(12);

  return (
    <Link
      href={to}
      aria-label={`Active now: ${title}`}
      className="fixed right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-active shadow-raised active:opacity-90"
      style={{ bottom }}
    >
      <span className="absolute inset-0 animate-ping rounded-full bg-active opacity-30" aria-hidden />
      <span className="absolute inset-1 rounded-full border border-on-brand/25" aria-hidden />
      <IonIcon icon={ionIcons['pulse-outline']} size={26} color={colors.onBrand} />
    </Link>
  );
}