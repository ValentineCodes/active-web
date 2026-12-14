'use client';

import { ProjectCreateWizard } from '@/components/project-flow/ProjectCreateWizard';
import { WizardHeader } from '@/components/create-flow/wizard-chrome';
import { Screen } from '@/components/ui/Screen';
import { WizardScreenSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState } from '@/components/ui/StateView';
import { clearCreateComposerReturn } from '@/features/navigation/create-tab-return';
import { useExitCreateWizard } from '@/features/navigation/use-exit-create-wizard';
import { useProject } from '@/features/projects/project-api';
import {
  canReuseProject,
  reuseProjectSeedFromRow,
  type ReuseProjectSeed,
} from '@/features/projects/reuse';
import { useRouter, useSearchParams } from '@/lib/navigation';

const WIZARD_STEP_COUNT = 7;

export function ProjectNewPage() {
  const router = useRouter();
  const params = useSearchParams();
  const exitWizard = useExitCreateWizard();
  const editId = params.get('edit');
  const fromId = editId ? null : params.get('from');
  const sourceProject = useProject(fromId ?? undefined);

  if (editId) {
    return (
      <ProjectCreateWizard
        editProjectId={editId}
        onClose={exitWizard}
        onSuccess={(href) => {
          clearCreateComposerReturn();
          router.replace(href);
        }}
      />
    );
  }

  if (fromId) {
    const cannotReuse =
      sourceProject.isSuccess &&
      sourceProject.data != null &&
      !canReuseProject(sourceProject.data);

    if (sourceProject.isPending) {
      return (
        <Screen>
          <WizardScreenSkeleton />
        </Screen>
      );
    }

    if (sourceProject.isError) {
      return (
        <Screen>
          <WizardHeader title="New project" step={0} stepCount={WIZARD_STEP_COUNT} onClose={exitWizard} />
          <EmptyState
            icon="document-outline"
            title="Could not load project"
            message="Go back and try again."
            action={{ label: 'Go back', onPress: exitWizard }}
          />
        </Screen>
      );
    }

    if (cannotReuse) {
      return (
        <Screen>
          <WizardHeader title="New project" step={0} stepCount={WIZARD_STEP_COUNT} onClose={exitWizard} />
          <EmptyState
            icon="document-outline"
            title="Cannot reuse this project"
            message="Only your projects where funding ended unsuccessfully can be reposted."
            action={{ label: 'Go back', onPress: exitWizard }}
          />
        </Screen>
      );
    }

    const reuseSeed: ReuseProjectSeed | undefined =
      sourceProject.data != null
        ? (reuseProjectSeedFromRow(sourceProject.data) ?? undefined)
        : undefined;

    return (
      <ProjectCreateWizard
        key={reuseSeed?.sourceProjectId ?? fromId}
        reuseSeed={reuseSeed}
        onClose={exitWizard}
        onSuccess={(href) => {
          clearCreateComposerReturn();
          router.replace(href);
        }}
      />
    );
  }

  return (
    <ProjectCreateWizard
      onClose={exitWizard}
      onSuccess={(href) => {
        clearCreateComposerReturn();
        router.replace(href);
      }}
    />
  );
}