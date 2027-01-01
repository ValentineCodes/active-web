'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { GiveMoneyIcon } from '@/components/project-flow/GiveMoneyIcon';
import { lightPalette } from '@/design-system/palette';
import { zIndex } from '@/design-system/layout';

const continueStyle = {
  backgroundColor: lightPalette.brand,
  backgroundImage: `linear-gradient(180deg, color-mix(in srgb, white 22%, ${lightPalette.brand}) 0%, ${lightPalette.brand} 46%, ${lightPalette.brandStrong} 100%)`,
  color: lightPalette.onBrand,
  boxShadow:
    'inset 0 1px 0 rgb(255 255 255 / 0.35), 0 10px 22px rgb(22 106 61 / 0.38), 0 2px 6px rgb(17 24 18 / 0.18)',
} as const;

const SPARKS = [
  { x: '-1.6rem', y: '-0.2rem', delay: '0.12s', size: '0.55rem', tone: 'bg-active' },
  { x: '1.7rem', y: '-0.45rem', delay: '0.18s', size: '0.4rem', tone: 'bg-warning' },
  { x: '-1.15rem', y: '1.35rem', delay: '0.22s', size: '0.35rem', tone: 'bg-warning' },
  { x: '1.25rem', y: '1.2rem', delay: '0.16s', size: '0.5rem', tone: 'bg-active' },
  { x: '0.15rem', y: '-1.7rem', delay: '0.26s', size: '0.45rem', tone: 'bg-brand' },
] as const;

function ContributionMark() {
  return (
    <div className="relative mx-auto h-36 w-36" aria-hidden>
      {SPARKS.map((spark) => (
        <span
          key={`${spark.x}${spark.y}`}
          className="absolute top-1/2 left-1/2"
          style={{ transform: `translate(${spark.x}, ${spark.y})` }}
        >
          <span
            className={`animate-contribute-spark block rounded-full ${spark.tone}`}
            style={{
              width: spark.size,
              height: spark.size,
              marginLeft: `calc(${spark.size} / -2)`,
              marginTop: `calc(${spark.size} / -2)`,
              animationDelay: spark.delay,
            }}
          />
        </span>
      ))}
      <div className="animate-contribute-mark flex h-full w-full items-center justify-center">
        <div className="flex h-28 w-28 items-center justify-center rounded-full bg-active-soft text-active">
          <GiveMoneyIcon size={72} />
        </div>
      </div>
    </div>
  );
}

export function ProjectContributeSuccessOverlay({
  open,
  amountLabel,
  projectTitle,
  fromCreator,
  onContinue,
}: {
  open: boolean;
  amountLabel: string;
  projectTitle: string;
  fromCreator: boolean;
  onContinue: () => void;
}) {
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    continueRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onContinue();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onContinue, open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center px-6"
      style={{ zIndex: zIndex.mediaViewer + 10 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="contribute-success-title"
    >
      <div
        className="animate-contribute-scrim absolute inset-0 bg-black/60"
        onClick={onContinue}
      />
      <div className="animate-contribute-success shadow-raised relative flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-hairline bg-elevated px-6 pt-8 pb-6 text-center">
        <ContributionMark />
        <div className="flex flex-col gap-2">
          <h2 id="contribute-success-title" className="text-2xl font-bold text-ink">
            {fromCreator ? 'Success' : 'Thank you'}
          </h2>
          <p className="text-base leading-6 text-muted">
            <span className="font-semibold text-ink">{amountLabel}</span> is now set aside for this
            project.
          </p>
          <p className="line-clamp-2 text-sm text-subtle">{projectTitle}</p>
        </div>
        <button
          ref={continueRef}
          type="button"
          onClick={onContinue}
          className="mt-1 min-h-12 rounded-full px-8 text-lg font-semibold active:opacity-90"
          style={continueStyle}
        >
          {fromCreator ? 'Continue' : "You're welcome"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
