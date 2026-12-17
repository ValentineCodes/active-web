'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { GroupChatReactionChip } from '@/features/gist/group-chat-emoji-reactions';
import { cn } from '@/lib/cn';

export const GROUP_CHAT_IN_BUBBLE_REACTION_CHIPS_ENABLED = true;

/** Horizontal inset from the bubble's left edge. */
export const GROUP_CHAT_REACTION_CHIP_LEFT_PERCENT = 10;

/** Share of chip height that overlaps upward into the bubble (remainder hangs below). */
export const GROUP_CHAT_REACTION_CHIP_OVERLAP_PERCENT = 10;

/** translateY applied to the chip row: 100% − overlap (90% of height sits below the bubble). */
export const GROUP_CHAT_REACTION_CHIP_TRANSLATE_Y_PERCENT =
  100 - GROUP_CHAT_REACTION_CHIP_OVERLAP_PERCENT;

/**
 * Bottom margin on the bubble positioning root when chips protrude below (~90% of chip height).
 * Chip control ≈ 28px tall (p-1.5 + text-xs); 90% ≈ 25px — mb-7 (1.75rem / 28px) clears the overlap.
 */
export const GROUP_CHAT_REACTION_BUBBLE_PROTRUSION_MARGIN_CLASS =
  'group-chat-bubble-reaction-protrusion-margin';

export function groupChatBubbleReactionSpacingClassName(hasReactionChips: boolean) {
  return hasReactionChips ? GROUP_CHAT_REACTION_BUBBLE_PROTRUSION_MARGIN_CLASS : undefined;
}

/** Shell element whose width defines how many chips fit in the reaction pill row. */
export const GROUP_CHAT_REACTION_BUBBLE_DATA_ATTR = 'data-group-chat-reaction-bubble';

export function groupChatReactionBubbleDataAttribute() {
  return { [GROUP_CHAT_REACTION_BUBBLE_DATA_ATTR]: '' } as const;
}

/** Max pill width: bubble width minus the left inset (chip anchor at 10%). */
function bubbleReactionPillMaxWidthPx(bubbleWidthPx: number) {
  return bubbleWidthPx * (1 - GROUP_CHAT_REACTION_CHIP_LEFT_PERCENT / 100);
}

function elementLayoutWidthPx(element: HTMLElement): number {
  return Math.max(
    element.getBoundingClientRect().width,
    element.offsetWidth,
    element.scrollWidth,
  );
}

function readGroupChatReactionBubbleWidthPx(bubble: HTMLElement): number {
  let width = elementLayoutWidthPx(bubble);

  const lineProbe = bubble.querySelector('[data-line-probe]');
  if (lineProbe instanceof HTMLElement) {
    width = Math.max(width, lineProbe.scrollWidth);
  }

  for (const element of bubble.querySelectorAll('img, video')) {
    if (element instanceof HTMLElement) {
      width = Math.max(width, elementLayoutWidthPx(element));
    }
  }

  for (const child of bubble.children) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.classList.contains('group-chat-reaction-chip-anchor')) continue;
    width = Math.max(width, elementLayoutWidthPx(child));
  }

  return width;
}

function ReactionPillSegment({ chip }: { chip: GroupChatReactionChip }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap">
      <span aria-hidden>{chip.emoji}</span>
      {chip.count >= 2 ? (
        <span className="text-[10px] leading-none tabular-nums text-muted">{chip.count}</span>
      ) : null}
    </span>
  );
}

function reactionPillOnlyWidthPx(
  chipWidths: number[],
  visibleCount: number,
  gapPx: number,
  horizontalPaddingPx: number,
) {
  let total = horizontalPaddingPx;
  for (let index = 0; index < visibleCount; index += 1) {
    if (index > 0) total += gapPx;
    total += chipWidths[index]!;
  }
  return total;
}

function reactionChipRowWidthPx(
  chipWidths: number[],
  visibleCount: number,
  overflowLabelWidthPx: number,
  pillGapPx: number,
  rowGapPx: number,
  horizontalPaddingPx: number,
) {
  const pillWidth = reactionPillOnlyWidthPx(
    chipWidths,
    visibleCount,
    pillGapPx,
    horizontalPaddingPx,
  );
  const overflowCount = chipWidths.length - visibleCount;
  if (overflowCount <= 0) return pillWidth;
  return pillWidth + rowGapPx + overflowLabelWidthPx;
}

function measureVisibleChipCount(
  chipWidths: number[],
  overflowLabelWidthPx: (overflowCount: number) => number,
  maxWidth: number,
  pillGapPx: number,
  rowGapPx: number,
  horizontalPaddingPx: number,
): { visibleCount: number; overflowCount: number } {
  if (chipWidths.length === 0) return { visibleCount: 0, overflowCount: 0 };

  if (
    reactionChipRowWidthPx(
      chipWidths,
      chipWidths.length,
      0,
      pillGapPx,
      rowGapPx,
      horizontalPaddingPx,
    ) <= maxWidth
  ) {
    return { visibleCount: chipWidths.length, overflowCount: 0 };
  }

  let visible = 1;
  for (let count = 1; count <= chipWidths.length; count += 1) {
    const overflowCount = chipWidths.length - count;
    const overflowWidth =
      overflowCount > 0 ? overflowLabelWidthPx(overflowCount) : 0;
    if (
      reactionChipRowWidthPx(
        chipWidths,
        count,
        overflowWidth,
        pillGapPx,
        rowGapPx,
        horizontalPaddingPx,
      ) <= maxWidth
    ) {
      visible = count;
    }
  }

  return { visibleCount: visible, overflowCount: chipWidths.length - visible };
}

/** Text bubbles shorter than this many characters cap visible reaction chips. */
export const GROUP_CHAT_SHORT_TEXT_REACTION_BODY_MAX_LENGTH = 5;

export const GROUP_CHAT_SHORT_TEXT_MAX_VISIBLE_REACTION_CHIPS = 2;

export function groupChatShortTextMaxVisibleReactionChips(body: string | undefined | null) {
  const trimmed = body?.trim() ?? '';
  if (trimmed.length === 0 || trimmed.length > GROUP_CHAT_SHORT_TEXT_REACTION_BODY_MAX_LENGTH) {
    return undefined;
  }
  return GROUP_CHAT_SHORT_TEXT_MAX_VISIBLE_REACTION_CHIPS;
}

function applyReactionChipLayoutRules(
  measured: { visibleCount: number; overflowCount: number },
  chipCount: number,
  maxVisibleChips?: number,
) {
  let visibleCount = Math.min(Math.max(0, measured.visibleCount), chipCount);
  if (maxVisibleChips !== undefined) {
    visibleCount = Math.min(visibleCount, maxVisibleChips);
  }
  return {
    visibleCount,
    overflowCount: Math.max(0, chipCount - visibleCount),
  };
}

function ReactionOverflowCountLabel({ hiddenReactionTypes }: { hiddenReactionTypes: number }) {
  return <>{`+${hiddenReactionTypes}`}</>;
}

export function GroupChatBubbleEdgeReactionChips(_props: {
  chips?: GroupChatReactionChip[];
  isGroupChat: boolean;
  onOpenReactions?: () => void;
  maxVisibleChips?: number;
}) {
  if (!GROUP_CHAT_IN_BUBBLE_REACTION_CHIPS_ENABLED) return null;
  const { chips, isGroupChat, onOpenReactions, maxVisibleChips } = _props;
  if (!isGroupChat || !chips?.length) return null;

  return (
    <GroupChatMessageReactionChips
      chips={chips}
      onOpenReactions={onOpenReactions}
      maxVisibleChips={maxVisibleChips}
    />
  );
}

export function GroupChatBubbleReactionOverlay({
  chips,
  isGroupChat,
  onOpenReactions,
  maxVisibleChips,
}: {
  chips?: GroupChatReactionChip[];
  isGroupChat: boolean;
  onOpenReactions?: () => void;
  maxVisibleChips?: number;
}) {
  if (!isGroupChat || !(chips?.length ?? 0)) return null;

  return (
    <div className="group-chat-reaction-chip-anchor">
      <GroupChatBubbleEdgeReactionChips
        chips={chips}
        isGroupChat={isGroupChat}
        onOpenReactions={onOpenReactions}
        maxVisibleChips={maxVisibleChips}
      />
    </div>
  );
}

/**
 * Bottom in-bubble timestamp row. With {@link GroupChatBubbleReactionOverlay} (default),
 * timestamps use the same layout as messages without reactions; chips are not in-flow.
 */
export function GroupChatBubbleBottomReactionRow({
  chips,
  isGroupChat = false,
  onToggleEmoji,
  timestamp,
  chipsUseOverlay = true,
}: {
  chips?: GroupChatReactionChip[];
  isGroupChat?: boolean;
  onToggleEmoji?: (emoji: string) => void;
  timestamp?: ReactNode;
  chipsUseOverlay?: boolean;
}) {
  const showChips = isGroupChat && (chips?.length ?? 0) > 0;
  if (!showChips) return timestamp ?? null;

  if (chipsUseOverlay) {
    return timestamp ?? null;
  }

  if (!timestamp) {
    return (
      <div className="mt-0.5 w-full min-w-0">
        <GroupChatBubbleEdgeReactionChips chips={chips} isGroupChat={isGroupChat} />
      </div>
    );
  }

  return (
    <div className="mt-0.5 flex w-full min-w-0 flex-row items-end justify-between gap-1">
      <GroupChatBubbleEdgeReactionChips chips={chips} isGroupChat={isGroupChat} />
      <span className="shrink-0">{timestamp}</span>
    </div>
  );
}

export function GroupChatMessageReactionChips({
  chips,
  className,
  onOpenReactions,
  maxVisibleChips,
}: {
  chips: GroupChatReactionChip[];
  className?: string;
  onOpenReactions?: () => void;
  /** When set, caps how many emoji chips render inside the pill (overflow uses +N). */
  maxVisibleChips?: number;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const measureChipRowRef = useRef<HTMLDivElement>(null);
  const measureOverflowRef = useRef<HTMLSpanElement>(null);
  const pillButtonRef = useRef<HTMLButtonElement>(null);
  const [layout, setLayout] = useState({ visibleCount: chips.length, overflowCount: 0 });

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const measureRow = measureChipRowRef.current;
    const measureOverflow = measureOverflowRef.current;
    const pillButton = pillButtonRef.current;
    if (!anchor || !measureRow || !measureOverflow || !pillButton) return;

    const bubble = anchor.closest(`[${GROUP_CHAT_REACTION_BUBBLE_DATA_ATTR}]`);
    if (!(bubble instanceof HTMLElement)) return;

    const remeasure = () => {
      const bubbleWidth = readGroupChatReactionBubbleWidthPx(bubble);
      if (bubbleWidth <= 0) return;

      const pillStyles = getComputedStyle(pillButton);
      const pillGapPx = Number.parseFloat(pillStyles.columnGap || pillStyles.gap || '4') || 4;
      const anchorStyles = getComputedStyle(anchor);
      const rowGapPx =
        Number.parseFloat(anchorStyles.columnGap || anchorStyles.gap || '4') || 4;
      const horizontalPaddingPx =
        (Number.parseFloat(pillStyles.paddingLeft) || 0) +
        (Number.parseFloat(pillStyles.paddingRight) || 0) +
        (Number.parseFloat(pillStyles.borderLeftWidth) || 0) +
        (Number.parseFloat(pillStyles.borderRightWidth) || 0);

      const maxWidth = bubbleReactionPillMaxWidthPx(bubbleWidth);
      const chipEls = measureRow.querySelectorAll('[data-reaction-chip-measure]');
      const chipWidths = [...chipEls].map(
        (element) => (element as HTMLElement).getBoundingClientRect().width,
      );
      if (
        chipWidths.length !== chips.length ||
        chipWidths.some((width) => width <= 0)
      ) {
        return;
      }
      const overflowLabelWidthPx = (overflowCount: number) => {
        measureOverflow.textContent = `+${overflowCount}`;
        return measureOverflow.getBoundingClientRect().width;
      };
      const measured = measureVisibleChipCount(
        chipWidths,
        overflowLabelWidthPx,
        maxWidth,
        pillGapPx,
        rowGapPx,
        horizontalPaddingPx,
      );
      const next = applyReactionChipLayoutRules(measured, chips.length, maxVisibleChips);
      setLayout((current) =>
        current.visibleCount === next.visibleCount && current.overflowCount === next.overflowCount
          ? current
          : next,
      );
    };

    const scheduleRemeasure = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(remeasure);
      });
    };

    remeasure();
    scheduleRemeasure();

    const observer = new ResizeObserver(scheduleRemeasure);
    observer.observe(bubble);
    observer.observe(measureRow);
    for (const media of bubble.querySelectorAll('img, video')) {
      if (media instanceof HTMLImageElement) {
        observer.observe(media);
        if (!media.complete) {
          media.addEventListener('load', scheduleRemeasure, { once: true });
        }
      } else if (media instanceof HTMLVideoElement) {
        observer.observe(media);
        media.addEventListener('loadedmetadata', scheduleRemeasure, { once: true });
      }
    }

    return () => observer.disconnect();
  }, [chips, maxVisibleChips]);

  if (chips.length === 0) return null;

  const { visibleCount, overflowCount } = applyReactionChipLayoutRules(
    layout,
    chips.length,
    maxVisibleChips,
  );
  const visibleChips = chips.slice(0, visibleCount);
  const hiddenReactionTypes = overflowCount;

  return (
    <>
      <div
        ref={anchorRef}
        className={cn(
          'pointer-events-auto flex max-w-full min-w-0 flex-row flex-nowrap items-center gap-1',
          className,
        )}
      >
        <div
          ref={measureChipRowRef}
          className="pointer-events-none invisible absolute left-0 top-0 -z-10 flex flex-row flex-nowrap items-center gap-1 whitespace-nowrap"
        >
          <div className="flex flex-row flex-nowrap items-center gap-1 px-1.5 py-1 text-xs text-ink">
            {chips.map((chip) => (
              <span key={chip.emoji} data-reaction-chip-measure className="inline-flex shrink-0">
                <ReactionPillSegment chip={chip} />
              </span>
            ))}
          </div>
          <span ref={measureOverflowRef} className="shrink-0 text-xs font-medium tabular-nums text-muted">
            +1
          </span>
        </div>
        <button
          ref={pillButtonRef}
          type="button"
          disabled={!onOpenReactions}
          aria-label="View reactions"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onOpenReactions?.();
          }}
          className={cn(
            'flex w-max max-w-full shrink-0 flex-row flex-nowrap items-center gap-1',
            'rounded-full border border-hairline/70 bg-elevated/50 px-1.5 py-1 text-xs text-ink shadow-sm backdrop-blur-sm active:opacity-80',
          )}
        >
          {visibleChips.map((chip) => (
            <ReactionPillSegment key={chip.emoji} chip={chip} />
          ))}
        </button>
        {hiddenReactionTypes > 0 ? (
          <button
            type="button"
            disabled={!onOpenReactions}
            aria-label={`${hiddenReactionTypes} more reaction types`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpenReactions?.();
            }}
            className="shrink-0 text-xs font-medium tabular-nums text-muted active:opacity-80"
          >
            <ReactionOverflowCountLabel hiddenReactionTypes={hiddenReactionTypes} />
          </button>
        ) : null}
      </div>
    </>
  );
}