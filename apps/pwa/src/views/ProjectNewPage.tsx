'use client';

import { ProjectCreateWizard } from '@/components/project-flow/ProjectCreateWizard';
import { clearCreateComposerReturn } from '@/features/navigation/create-tab-return';
import { useExitCreateWizard } from '@/features/navigation/use-exit-create-wizard';
import { useRouter, useSearchParams } from '@/lib/navigation';

export function ProjectNewPage() {
  const router = useRouter();
  const params = useSearchParams();
  const exitWizard = useExitCreateWizard();
  const editId = params.get('edit');
  return (
    <ProjectCreateWizard
      editProjectId={editId ?? undefined}
      onClose={exitWizard}
      onSuccess={(href) => {
        clearCreateComposerReturn();
        router.replace(href);
      }}
    />
  );
}