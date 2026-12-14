'use client';

import { GistComposer } from '@/components/gist/GistComposer';
import { Screen } from '@/components/ui/Screen';
import { useExitCreateWizard } from '@/features/navigation/use-exit-create-wizard';

export function GistNewPage() {
  const onClose = useExitCreateWizard();

  return (
    <Screen className="h-full min-h-[100dvh]">
      <GistComposer onClose={onClose} />
    </Screen>
  );
}