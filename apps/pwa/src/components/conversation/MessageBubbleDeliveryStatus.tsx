'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { MessageBubbleTimestamp } from '@/components/conversation/MessageBubbleTimestamp';
import type { OutboundMessageDeliveryState } from '@/features/requests/conversation-message-model';
import { cn } from '@/lib/cn';

export function MessageBubbleDeliveryStatus({
  createdAt,
  isOutgoing,
  outboundDeliveryState,
  layout = 'below',
}: {
  createdAt: string;
  isOutgoing: boolean;
  outboundDeliveryState?: OutboundMessageDeliveryState;
  layout?: 'below' | 'embedded';
}) {
  if (isOutgoing && outboundDeliveryState === 'sending') {
    return (
      <span
        className={cn(
          'inline-flex items-center leading-none text-on-brand/70',
          layout === 'embedded' ? 'align-bottom' : 'mt-0.5 justify-end',
        )}
        role="status"
        aria-label="Sending"
      >
        <IonIcon icon={ionIcons['time-outline']} size={14} />
      </span>
    );
  }

  if (isOutgoing && outboundDeliveryState === 'failed') {
    return (
      <span
        className={cn(
          'inline-flex items-center leading-none text-danger [&_svg]:text-danger',
          layout === 'embedded' ? 'align-bottom' : 'mt-0.5 justify-end',
        )}
        role="status"
        aria-label="Message not sent"
      >
        <IonIcon icon={ionIcons['alert-circle']} size={14} color="currentColor" />
      </span>
    );
  }

  return (
    <MessageBubbleTimestamp createdAt={createdAt} isOutgoing={isOutgoing} layout={layout} />
  );
}