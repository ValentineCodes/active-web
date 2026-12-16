import { View } from 'react-native';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { ReportIssueModal } from '@/components/ReportIssueModal';
import {
  usePostOverflowActions,
  type PostOverflowInput,
} from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';

export function FeedPostOverflowPanel(input: PostOverflowInput & { lightIcon?: boolean }) {
  const { lightIcon, ...overflowInput } = input;
  const overflow = usePostOverflowActions(overflowInput);

  return (
    <View className="absolute right-0 top-0 p-2" style={{ zIndex: 4 }}>
      <PostOverflowMenuButton
        menuActions={overflow.menuActions}
        lightIcon={lightIcon}
        expandedHitTarget
      />
      <ReportIssueModal
        visible={overflow.reportOpen}
        issues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        onClose={() => overflow.setReportOpen(false)}
        onSubmit={(payload) => overflow.submitReport(payload.issueId, payload.comment)}
      />
    </View>
  );
}