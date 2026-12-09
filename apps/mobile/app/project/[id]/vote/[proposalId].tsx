import { differenceInSeconds } from 'date-fns';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { InlineError, LoadingState } from '@/components/ui/StateView';
import {
  useCastProjectVoteBallot,
  useProjectVoteProposal,
} from '@/features/projects/project-vote-api';
import { formatWhenHome } from '@/lib/format';
import { showAppToast } from '@/lib/toast';

export default function ProjectVoteScreen() {
  const { id: projectId, proposalId } = useLocalSearchParams<{
    id: string;
    proposalId: string;
  }>();
  const proposal = useProjectVoteProposal(proposalId);
  const cast = useCastProjectVoteBallot(projectId ?? '', proposalId ?? '');
  const row = proposal.data;

  const secondsLeft =
    row?.closes_at && row.status === 'open'
      ? Math.max(0, differenceInSeconds(new Date(row.closes_at), new Date()))
      : 0;
  const total = row?.total_weight_kobo ?? 0;
  const yesPct =
    total > 0 ? Math.round(((row?.yes_weight_kobo ?? 0) / total) * 100) : 0;
  const noPct = total > 0 ? Math.round(((row?.no_weight_kobo ?? 0) / total) * 100) : 0;
  const voteOpen = row?.status === 'open' && secondsLeft > 0;

  if (proposal.isPending) {
    return (
      <Screen>
        <Header title="Contributor vote" onBack={() => router.back()} />
        <LoadingState label="Loading vote…" />
      </Screen>
    );
  }

  if (proposal.isError || !row) {
    return (
      <Screen>
        <Header title="Contributor vote" onBack={() => router.back()} />
        <InlineError error={proposal.error ?? new Error('Vote not found')} onRetry={() => void proposal.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Contributor vote" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        <Text className="font-display text-xl text-ink">{row.assignment_title ?? 'Project vote'}</Text>
        {row.submission_note ? <Text className="text-sm text-ink">{row.submission_note}</Text> : null}
        <View className="rounded-2xl bg-surface p-3">
          <Text className="text-sm text-muted">
            Weighted yes {yesPct}% · no {noPct}%
          </Text>
          <Text className="mt-1 text-sm text-muted">
            {voteOpen
              ? `Closes ${formatWhenHome(row.closes_at)}. No vote counts as yes.`
              : `Status: ${row.status.replaceAll('_', ' ')}`}
          </Text>
        </View>
        {row.viewer_may_vote ? (
          <View className="gap-2">
            <Button
              label={row.viewer_ballot === true ? 'Voted yes' : 'Vote yes'}
              disabled={cast.isPending || row.viewer_ballot === true}
              loading={cast.isPending}
              onPress={() =>
                cast.mutate(true, {
                  onSuccess: () => showAppToast('Vote recorded: yes', { type: 'success' }),
                })
              }
            />
            <Button
              label={row.viewer_ballot === false ? 'Voted no' : 'Vote no'}
              variant="secondary"
              disabled={cast.isPending || row.viewer_ballot === false}
              onPress={() =>
                cast.mutate(false, {
                  onSuccess: () => showAppToast('Vote recorded: no', { type: 'success' }),
                })
              }
            />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}