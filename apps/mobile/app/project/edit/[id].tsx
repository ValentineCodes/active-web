import { useLocalSearchParams, type Href, router } from 'expo-router';

import { ProjectCreateWizard } from '@/components/project-flow/ProjectCreateWizard';

export default function ProjectEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!id) return null;
  return (
    <ProjectCreateWizard
      editProjectId={id}
      onClose={() => router.back()}
      onSuccess={(projectId) => router.replace(`/project/${projectId}` as Href)}
    />
  );
}