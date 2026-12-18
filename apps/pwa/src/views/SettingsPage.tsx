'use client';

import { useState } from 'react';

import { FlowScreen } from '@/components/layout/FlowScreen';
import { SettingsGroup, SettingsRow } from '@/components/profile/SettingsRow';
import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import { ThemePreferenceSegment } from '@/components/settings/ThemePreferenceSegment';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { InlineError } from '@/components/ui/StateView';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { useMyReputation, useSetCrownPublic } from '@/features/profile/reputation-api';
import { APP_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { toast } from 'sonner';
import { useTheme, useColors } from '@/theme/ThemeProvider';
import { useChatAttachmentAutoDownloadPreference } from '@/features/requests/chat-attachment-auto-download-preference';

export function SettingsPage() {
  const [reportIssueOpen, setReportIssueOpen] = useState(false);
  const colors = useColors();
  const { preference, setPreference } = useTheme();
  const reputation = useMyReputation();
  const setCrownPublic = useSetCrownPublic();
  const crownVisible = reputation.data?.crown_public ?? true;
  const crownSwitchDisabled = setCrownPublic.isPending || (reputation.isPending && reputation.data === undefined);
  const [chatAutoDownload, setChatAutoDownload] = useChatAttachmentAutoDownloadPreference();

  return (
    <>
      <FlowScreen title="Settings" backTo="/profile" bodyClassName="flex flex-col gap-6 pb-8">
        <SettingsGroup title="Crown & conduct">
          <div className="flex flex-row items-center gap-3 px-4 py-3.5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface"
              aria-hidden
            >
              <IonIcon icon={ionIcons['shield-checkmark']} size={20} color={colors.active} />
            </span>

            <p className="text-base font-medium text-ink flex-1">Show Crown</p>
            
            <ToggleSwitch
              aria-label="Show Crown"
              checked={crownVisible}
              disabled={crownSwitchDisabled}
              onChange={(next) => {
                setCrownPublic.mutate(next, {
                  onSuccess: () =>
                    toast.success(next ? 'Crown visible publicly' : 'Crown hidden on public profile'),
                  onError: (error) =>
                    toast.warning(
                      error instanceof Error ? error.message : 'Could not update Crown visibility',
                    ),
                });
              }}
            />
          </div>
          {setCrownPublic.isError ? (
            <div className="px-4 pb-4">
              <InlineError error={setCrownPublic.error} />
            </div>
          ) : null}
        </SettingsGroup>

        <SettingsGroup title="Notifications">
          <SettingsRow label="Push and in-app" to="/notification-settings" icon="notifications-outline" />
        </SettingsGroup>

        <SettingsGroup title="Preferences">
          <div className="flex flex-row items-center gap-3 px-4 py-3.5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface"
              aria-hidden
            >
              <IonIcon icon={ionIcons['chatbubbles-outline']} size={20} color={colors.active} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-medium text-ink">Auto-download chat media</p>
              <p className="text-sm text-muted">Fetch photos, videos, and files automatically in chats.</p>
            </div>
            <ToggleSwitch
              aria-label="Auto-download chat media"
              checked={chatAutoDownload}
              onChange={(next) => {
                setChatAutoDownload(next);
                toast.success(
                  next ? 'Chat media will download automatically' : 'Tap to download chat attachments',
                );
              }}
            />
          </div>
          <div className="flex flex-col gap-3 px-4 py-4">
            <div className="flex flex-row items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface"
                aria-hidden
              >
                <IonIcon icon={ionIcons['settings-outline']} size={20} color={colors.active} />
              </span>
              <p className="text-base font-medium text-ink">Appearance</p>
            </div>
            <ThemePreferenceSegment value={preference} onChange={setPreference} />
          </div>
        </SettingsGroup>

        <SettingsGroup title="Privacy">
          <SettingsRow label="Blocked users" to="/settings/blocked-users" icon="ban-outline" />
        </SettingsGroup>

        <SettingsGroup title="Support">
          <SettingsRow label="Report a problem" onClick={() => setReportIssueOpen(true)} icon="alert-circle" />
        </SettingsGroup>
      </FlowScreen>

      <ReportIssueModal
        open={reportIssueOpen}
        issues={APP_REPORT_ISSUES}
        onClose={() => setReportIssueOpen(false)}
        onSubmit={() => toast.success('Thanks — we received your report')}
      />
    </>
  );
}