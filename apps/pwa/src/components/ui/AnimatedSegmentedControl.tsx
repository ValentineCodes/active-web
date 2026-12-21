'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/lib/cn';

type Option<T extends string> = {
  value: T;
  label: string;
};

export function AnimatedSegmentedControl<T extends string>({
  value,
  options,
  onChange,
  className,
  optionClassName,
  indicatorClassName,
  selectedOptionClassName = 'text-ink',
  transitionDurationMs = 200,
}: {
  value: T;
  options: readonly Option<T>[];
  onChange: (next: T) => void;
  className?: string;
  optionClassName?: string;
  indicatorClassName?: string;
  selectedOptionClassName?: string;
  transitionDurationMs?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState({ left: 0, width: 0, visible: false });

  const selectedIndex = options.findIndex((option) => option.value === value);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const option = optionRefs.current[selectedIndex];
      if (!option) return;
      const containerRect = container.getBoundingClientRect();
      const optionRect = option.getBoundingClientRect();
      if (optionRect.width === 0) return;
      setIndicator({
        left: optionRect.left - containerRect.left,
        width: optionRect.width,
        visible: true,
      });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [options, selectedIndex, value]);

  return (
    <div
      ref={containerRef}
      className={cn('relative flex flex-row rounded-full bg-surface p-1', className)}
      role="group"
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute bottom-1 top-1 rounded-full bg-elevated ease-out',
          indicator.visible ? 'opacity-100' : 'opacity-0',
          indicatorClassName,
        )}
        style={{
          left: 0,
          width: indicator.width,
          transform: `translateX(${indicator.left}px)`,
          transitionProperty: 'transform, width, opacity',
          transitionDuration: `${transitionDurationMs}ms`,
          transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      />
      {options.map((option, index) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              optionRefs.current[index] = node;
            }}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              if (!selected) onChange(option.value);
            }}
            className={cn(
              'relative z-10 inline-flex items-center justify-center rounded-full px-4 py-2 text-center text-sm font-semibold capitalize transition-colors active:opacity-90',
              selected ? selectedOptionClassName : 'text-muted',
              optionClassName,
            )}
            style={{ transitionDuration: `${transitionDurationMs}ms` }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}