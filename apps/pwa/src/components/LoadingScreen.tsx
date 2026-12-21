import { ActiveLogo } from '@/components/ui/ActiveLogo';
import { Screen } from '@/components/ui/Screen';

export function LoadingScreen(_props: { label?: string }) {
  return (
    <Screen className="items-center justify-center">
      <ActiveLogo size={96} className="h-24 w-24" />
    </Screen>
  );
}
