'use client';

import { createPortal } from 'react-dom';

import type { PostSubmitOverlayPhase } from '@/features/requests/post-submit-overlay';
import { zIndex } from '@/design-system/layout';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  open: boolean;
  phase: PostSubmitOverlayPhase;
  /** 0–100 when length is known; null = indeterminate bar animation */
  progressPercent: number | null;
  label: string;
  onCancel?: () => void;
};

function PulsingLoader({ color }: { color: string }) {
  return (
    <div className="relative flex h-14 w-14 items-center justify-center" aria-hidden>
      <div
        className="absolute inset-0 animate-ping rounded-full opacity-30"
        style={{ backgroundColor: color }}
      />
      <div
        className="h-10 w-10 animate-spin rounded-full"
        style={{
          borderWidth: 2,
          borderStyle: 'solid',
          borderLeftColor: color,
          borderRightColor: color,
          borderBottomColor: color,
          borderTopColor: 'transparent',
        }}
      />
    </div>
  );
}

function SlimProgressBar({
  percent,
  indeterminate,
  fillColor,
}: {
  percent: number;
  indeterminate: boolean;
  fillColor: string;
}) {
  if (indeterminate) {
    return (
      <div className="h-1 w-44 overflow-hidden rounded-full bg-white/20">
        <div
          className="h-full w-1/3 rounded-full motion-safe:animate-[post-submit-progress-slide_1.1s_ease-in-out_infinite]"
          style={{ backgroundColor: fillColor }}
        />
      </div>
    );
  }

  const clamped = Math.min(100, Math.max(0, percent));
  return (
    <div className="h-1 w-44 overflow-hidden rounded-full bg-white/20">
      <div
        className="h-full rounded-full transition-[width] duration-200 ease-out"
        style={{ width: `${clamped}%`, backgroundColor: fillColor }}
      />
    </div>
  );
}

export function RequestPostSubmitOverlay({ open, phase, progressPercent, label, onCancel }: Props) {
  const colors = useColors();

  if (!open || typeof document === 'undefined') return null;

  const showSpinner = phase !== 'posting';
  const showProgressBar = phase !== 'posting';
  const indeterminate = progressPercent == null;

  const overlayZ = zIndex.mediaViewer + 10;

  return createPortal(
    <>
      <style>{`
        @keyframes post-submit-progress-slide {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(360%); }
        }
      `}</style>
      {/* Full-screen dim; body starts below wizard header so Close stays tappable. */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{ zIndex: overlayZ }}
        aria-hidden
      >
        <div
          className="pointer-events-auto absolute inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top)+3.25rem)] flex flex-col items-center justify-center bg-black/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal
          aria-busy
          aria-label={label}
        >
        <div className="flex flex-col items-center gap-4 px-6">
          {showSpinner ? <PulsingLoader color={colors.brand} /> : null}
          <p className="text-center text-sm font-medium text-white/90">{label}</p>
          {showProgressBar ? (
            <>
              <SlimProgressBar
                percent={progressPercent ?? 0}
                indeterminate={indeterminate}
                fillColor={colors.brand}
              />
              {!indeterminate ? (
                <p className="text-xs tabular-nums text-white/65">{progressPercent}%</p>
              ) : null}
              {onCancel ? (
                <button
                  type="button"
                  onClick={onCancel}
                  className="text-xs text-white/50 underline-offset-2 transition-colors hover:text-white/75 hover:underline"
                >
                  Cancel
                </button>
              ) : null}
            </>
          ) : (
            <SlimProgressBar percent={0} indeterminate fillColor={colors.brand} />
          )}
        </div>
        </div>
      </div>
    </>,
    document.body,
  );
}