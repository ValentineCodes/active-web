'use client';

import { useRouter, useSearchParams } from '@/lib/navigation';

import { RequestCreateWizard } from '@/components/request-flow/RequestCreateWizard';
import { WizardHeader } from '@/components/create-flow/wizard-chrome';
import { Screen } from '@/components/ui/Screen';
import { WizardScreenSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState } from '@/components/ui/StateView';
import { clearCreateComposerReturn } from '@/features/navigation/create-tab-return';
import { useExitCreateWizard } from '@/features/navigation/use-exit-create-wizard';
import { useMyRequest } from '@/features/requests/requester-api';
import {
  canReuseRequest,
  reuseRequestSeedFromRow,
  type ReuseRequestSeed,
} from '@/features/requests/reuse';

const WIZARD_STEP_COUNT = 6;

export function RequestNewPage() {
  const params = useSearchParams();
  const router = useRouter();
  const exitWizard = useExitCreateWizard();
  const editId = params.get('edit');
  const fromId = editId ? null : params.get('from');
  const sourceRequest = useMyRequest(fromId ?? '');

  if (editId) {
    return (
      <RequestCreateWizard
        editRequestId={editId}
        onClose={exitWizard}
        onSuccess={(href) => {
          clearCreateComposerReturn();
          router.push(href);
        }}
      />
    );
  }

  if (fromId) {
    const cannotReuse =
      sourceRequest.isSuccess &&
      sourceRequest.data != null &&
      !canReuseRequest(sourceRequest.data.status, sourceRequest.data.expires_at);

    if (sourceRequest.isPending) {
      return (
        <Screen>
          <WizardScreenSkeleton />
        </Screen>
      );
    }

    if (sourceRequest.isError) {
      return (
        <Screen>
          <WizardHeader title="New request" step={0} stepCount={WIZARD_STEP_COUNT} onClose={exitWizard} />
          <EmptyState
            icon="document-outline"
            title="Could not load request"
            message="Go back and try again."
            action={{ label: 'Go back', onPress: exitWizard }}
          />
        </Screen>
      );
    }

    if (cannotReuse) {
      return (
        <Screen>
          <WizardHeader title="New request" step={0} stepCount={WIZARD_STEP_COUNT} onClose={exitWizard} />
          <EmptyState
            icon="document-outline"
            title="Cannot reuse this request"
            message="Only finished or expired requests can be sent again."
            action={{ label: 'Go back', onPress: exitWizard }}
          />
        </Screen>
      );
    }

    const reuseSeed: ReuseRequestSeed | undefined =
      sourceRequest.data != null
        ? (reuseRequestSeedFromRow(sourceRequest.data) ?? undefined)
        : undefined;

    return (
      <RequestCreateWizard
        key={reuseSeed?.sourceRequestId ?? fromId}
        reuseSeed={reuseSeed}
        onClose={exitWizard}
        onSuccess={(href) => {
          clearCreateComposerReturn();
          router.push(href);
        }}
      />
    );
  }

  return (
    <RequestCreateWizard
      onClose={exitWizard}
      onSuccess={(href) => {
        clearCreateComposerReturn();
        router.push(href);
      }}
    />
  );
}