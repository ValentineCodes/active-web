import { SettingsMenuSkeleton } from '@/components/ui/content-skeletons';
import { Screen } from '@/components/ui/Screen';

export function LoadingScreen(_props: { label?: string }) {
  return (
    <Screen>
      <SettingsMenuSkeleton />
    </Screen>
  );
}