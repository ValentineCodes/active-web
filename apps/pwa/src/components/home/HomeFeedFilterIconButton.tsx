'use client';

import { cn } from '@/lib/cn';

/** Shared geometry so both slider rows span the same width (knob + gap + track). */
const GLYPH = {
  rowLeft: 5,
  rowRight: 19,
  knobR: 2.35,
  knobTrackGap: 2.75,
  topY: 8,
  bottomY: 16,
} as const;

const ROW_SPAN = GLYPH.rowRight - GLYPH.rowLeft;
const TRACK_LEN = ROW_SPAN - GLYPH.knobR * 2 - GLYPH.knobTrackGap;

const TOP_KNOB_CX = GLYPH.rowLeft + GLYPH.knobR;
const TOP_TRACK_X1 = TOP_KNOB_CX + GLYPH.knobR + GLYPH.knobTrackGap;
const TOP_TRACK_X2 = TOP_TRACK_X1 + TRACK_LEN;

const BOTTOM_TRACK_X1 = GLYPH.rowLeft;
const BOTTOM_TRACK_X2 = BOTTOM_TRACK_X1 + TRACK_LEN;
const BOTTOM_KNOB_CX = BOTTOM_TRACK_X2 + GLYPH.knobTrackGap + GLYPH.knobR;

function FeedSlidersGlyph({ className }: { className?: string }) {
  const stroke = {
    stroke: 'currentColor',
    strokeWidth: GLYPH.knobR,
    strokeLinecap: 'round' as const,
    fill: 'none',
  };

  return (
    <svg
      viewBox="0 0 24 24"
      width={22}
      height={22}
      className={className}
      aria-hidden
    >
      <circle cx={TOP_KNOB_CX} cy={GLYPH.topY} r={GLYPH.knobR} fill="currentColor" />
      <line x1={TOP_TRACK_X1} y1={GLYPH.topY} x2={TOP_TRACK_X2} y2={GLYPH.topY} {...stroke} />
      <line
        x1={BOTTOM_TRACK_X1}
        y1={GLYPH.bottomY}
        x2={BOTTOM_TRACK_X2}
        y2={GLYPH.bottomY}
        {...stroke}
      />
      <circle cx={BOTTOM_KNOB_CX} cy={GLYPH.bottomY} r={GLYPH.knobR} fill="currentColor" />
    </svg>
  );
}

export function HomeFeedFilterIconButton({
  active = false,
  onPress,
}: {
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label="Filter feed"
      onClick={onPress}
      className={cn(
        'inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-90',
        active ? 'bg-brand-soft text-brand' : 'bg-surface text-ink',
      )}
    >
      <FeedSlidersGlyph />
    </button>
  );
}