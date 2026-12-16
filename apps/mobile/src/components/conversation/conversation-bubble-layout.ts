import { cn } from '@/lib/cn';

export const CONVERSATION_BUBBLE_X = 'px-3';
export const CONVERSATION_BUBBLE_Y = 'py-2';

export const CONVERSATION_BUBBLE_SHELL_RADIUS = 'rounded-2xl';
export const CONVERSATION_BUBBLE_SHELL_TAIL_OUTGOING = 'rounded-br-md';
export const CONVERSATION_BUBBLE_SHELL_TAIL_INCOMING = 'rounded-bl-md';

export const GROUP_CHAT_BUBBLE_SHELL_INCOMING_SHARP =
  'rounded-tl-3xl rounded-tr-3xl rounded-bl-none rounded-br-3xl border border-hairline bg-elevated';
export const GROUP_CHAT_BUBBLE_SHELL_OUTGOING_SHARP =
  'rounded-tl-3xl rounded-tr-3xl rounded-bl-3xl rounded-br-none bg-active';
export const GROUP_CHAT_BUBBLE_SHELL_INCOMING_ROUNDED =
  'rounded-tl-3xl rounded-tr-3xl rounded-bl-3xl rounded-br-3xl border border-hairline bg-elevated';
export const GROUP_CHAT_BUBBLE_SHELL_OUTGOING_ROUNDED =
  'rounded-tl-3xl rounded-tr-3xl rounded-bl-3xl rounded-br-3xl bg-active';

export function messageBubbleShellClassName({
  isOutgoing,
  isGroupChat = false,
  isLastInSenderCluster = true,
}: {
  isOutgoing: boolean;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
}) {
  if (!isGroupChat) {
    return cn(
      CONVERSATION_BUBBLE_SHELL_RADIUS,
      isOutgoing
        ? cn(CONVERSATION_BUBBLE_SHELL_TAIL_OUTGOING, 'bg-active')
        : cn(CONVERSATION_BUBBLE_SHELL_TAIL_INCOMING, 'border border-hairline bg-elevated'),
    );
  }

  if (isLastInSenderCluster) {
    return isOutgoing
      ? GROUP_CHAT_BUBBLE_SHELL_OUTGOING_SHARP
      : GROUP_CHAT_BUBBLE_SHELL_INCOMING_SHARP;
  }

  return isOutgoing
    ? GROUP_CHAT_BUBBLE_SHELL_OUTGOING_ROUNDED
    : GROUP_CHAT_BUBBLE_SHELL_INCOMING_ROUNDED;
}