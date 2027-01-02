import { format, formatDistanceToNowStrict, isToday, isYesterday, subDays } from 'date-fns';

import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import type { NotificationType } from '@/features/notifications/types';
import { getColors } from '@/theme/ThemeProvider';

export function formatInboxRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();

  if (isToday(date)) {
    const raw = formatDistanceToNowStrict(date, { addSuffix: false });
    if (raw === 'less than a minute') return 'now';

    const match = /^(\d+) (second|minute|hour)s?$/.exec(raw);
    if (!match) return 'now';

    const value = Number(match[1]);
    switch (match[2]) {
      case 'second':
        return value <= 1 ? 'now' : `${value}s`;
      case 'minute':
        return `${value}m`;
      case 'hour':
        return `${value}h`;
      default:
        return 'now';
    }
  }

  if (isYesterday(date)) return 'Yesterday';
  if (date >= subDays(now, 6)) return format(date, 'EEE');
  return format(date, 'd MMM');
}

type NotificationVisual = {
  icon: IonIconName;
  iconColor: string;
  iconBackground: string;
  useNairaSymbol?: boolean;
};

function inboxIconFromMetadata(
  metadata: Record<string, unknown> | null | undefined,
): IonIconName | null {
  const icon = metadata?.icon;
  if (typeof icon === 'string' && icon in ionIcons) {
    return icon as IonIconName;
  }
  return null;
}

export function notificationVisual(
  type: NotificationType,
  metadata?: Record<string, unknown> | null,
): NotificationVisual {
  const colors = getColors();
  const metadataIcon = inboxIconFromMetadata(metadata);
  const blue = {
    iconBackground: colors.notificationChipBlueBg,
    iconColor: colors.notificationChipBlueFg,
  };
  const purple = {
    iconBackground: colors.notificationChipPurpleBg,
    iconColor: colors.notificationChipPurpleFg,
  };
  const green = {
    iconBackground: colors.notificationChipGreenBg,
    iconColor: colors.notificationChipGreenFg,
  };
  const amber = {
    iconBackground: colors.notificationChipAmberBg,
    iconColor: colors.notificationChipAmberFg,
  };
  const red = {
    iconBackground: colors.notificationChipRedBg,
    iconColor: colors.notificationChipRedFg,
  };
  switch (type) {
    case 'response_received':
    case 'new_responses':
      return { icon: 'notifications-outline', ...blue };
    case 'matching_request':
    case 'project_matching':
      return { icon: 'location-outline', ...blue };
    case 'request_expiring':
    case 'request_awaiting_review':
    case 'request_expired':
      return { icon: 'notifications-outline', ...amber };
    case 'response_accepted':
    case 'response_not_selected':
    case 'project_contributor_invited':
      return { icon: 'checkmark-circle', ...blue };
    case 'project_contribution_received':
      return { icon: 'notifications-outline', ...green, useNairaSymbol: true };
    case 'project_offer_received':
    case 'project_funding_opened':
    case 'project_membership':
    case 'project_closed':
    case 'project_work_update':
      return { icon: 'notifications-outline', ...blue };
    case 'project_funding_reached':
      return { icon: 'checkmark-circle', ...green };
    case 'project_funding_expired':
    case 'project_vote_reminder':
    case 'project_submission_reminder':
      return { icon: 'notifications-outline', ...amber };
    case 'completion_requested':
      return { icon: 'checkmark-circle', ...purple };
    case 'payment_secured':
    case 'funds_returned':
    case 'payment_released':
    case 'payment_received':
    case 'withdrawal_submitted':
    case 'withdrawal_processing':
    case 'withdrawal_successful':
    case 'withdrawal_failed':
    case 'funds_released_after_resolution':
      return { icon: 'notifications-outline', ...green, useNairaSymbol: true };
    case 'new_message':
    case 'missed_call':
      return { icon: 'notifications-outline', ...blue };
    case 'request_cancelled':
    case 'helper_cancelled':
    case 'cancellation_confirmed':
    case 'engagement_cancellation_requested':
    case 'engagement_cancellation_declined':
      return { icon: 'alert-circle', ...amber };
    case 'problem_reported':
    case 'dispute_opened':
    case 'dispute_resolved':
      return { icon: 'alert-circle', ...red };
    case 'rate_experience':
      return {
        icon: 'notifications-outline',
        iconColor: colors.warning,
        iconBackground: colors.warningSoft,
      };
    case 'gist_chat_member_blocked':
      return {
        icon: metadataIcon ?? 'ban-outline',
        ...red,
      };
    case 'gist_chat_member_unblocked':
      return {
        icon: metadataIcon ?? 'checkmark-circle',
        ...blue,
      };
    default:
      if (metadataIcon) {
        return { icon: metadataIcon, ...blue };
      }
      return { icon: 'notifications-outline', ...blue };
  }
}
