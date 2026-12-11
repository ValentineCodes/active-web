'use client';

import { useRouter, useSearchParams } from '@/lib/navigation';

import { RequestCreateWizard } from '@/components/request-flow/RequestCreateWizard';
import { clearCreateComposerReturn } from '@/features/navigation/create-tab-return';
import { useExitCreateWizard } from '@/features/navigation/use-exit-create-wizard';

export function RequestNewPage() {
  const params = useSearchParams();
  const router = useRouter();
  const exitWizard = useExitCreateWizard();
  const editId = params.get('edit');

  return (
    <RequestCreateWizard
      editRequestId={editId ?? undefined}
      onClose={exitWizard}
      onSuccess={(href) => {
        clearCreateComposerReturn();
        router.push(href);
      }}
    />
  );
}