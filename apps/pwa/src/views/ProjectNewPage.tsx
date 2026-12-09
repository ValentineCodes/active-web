'use client';

import { ProjectCreateWizard } from '@/components/project-flow/ProjectCreateWizard';
import { useRouter, useSearchParams } from '@/lib/navigation';

export function ProjectNewPage() {
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get('edit');
  return (
    <ProjectCreateWizard
      editProjectId={editId ?? undefined}
      onClose={() => router.back()}
      onSuccess={(href) => router.replace(href)}
    />
  );
}