import { cn } from '@/lib/cn';

/** Shared horizontal inset for conversation message bubbles (PWA). */
export const CONVERSATION_BUBBLE_X = 'px-3';
export const CONVERSATION_BUBBLE_Y = 'py-2';

export const CONVERSATION_BUBBLE_WRAP = 'w-fit max-w-full';

/** Direct / 1:1 bubbles — rounded-2xl (16px) with rounded-*-md tail (6px). */
export const CONVERSATION_BUBBLE_SHELL_RADIUS = 'rounded-2xl';
export const CONVERSATION_BUBBLE_SHELL_TAIL_OUTGOING = 'rounded-br-md';
export const CONVERSATION_BUBBLE_SHELL_TAIL_INCOMING = 'rounded-bl-md';

/**
 * Group chat shells — four explicit per-corner classes (no radius shorthand, no tail radii).
 * Received: BL square (avatar side); TL/TR/BR at 24px.
 * Sent: BR square (avatar side); TL/TR/BL at 24px.
 */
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
        : cn(CONVERSATION_BUBBLE_SHELL_TAIL_INCOMING, 'border-hairline bg-elevated border'),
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
