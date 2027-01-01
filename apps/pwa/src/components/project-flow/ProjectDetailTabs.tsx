'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/lib/cn';

export type ProjectDetailTab =
  | 'response'
  | 'work'
  | 'workers'
  | 'contributors'
  | 'decisions'
  | 'finances'
  | 'activity';

const INDICATOR_WIDTH = 28;

const TAB_LABELS: Record<ProjectDetailTab, string> = {
  response: 'Response',
  work: 'Your work',
  workers: 'Workers',
  contributors: 'Contributors',
  decisions: 'Decisions',
  finances: 'Finances',
  activity: 'Activity',
};

export function ProjectDetailTabs({
  active,
  onChange,
  tabs,
}: {
  active: ProjectDetailTab;
  onChange: (tab: ProjectDetailTab) => void;
  tabs: ProjectDetailTab[];
}) {
  const visibleTabs = tabs.map((id) => ({ id, label: TAB_LABELS[id] }));

  const containerRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicatorLeft, setIndicatorLeft] = useState(0);
  const [indicatorReady, setIndicatorReady] = useState(false);
  const activeIndex = Math.max(0, visibleTabs.findIndex((tab) => tab.id === active));

  const measureIndicator = useCallback(() => {
    const container = containerRef.current;
    const tab = tabRefs.current[activeIndex];
    if (!container || !tab) {
      setIndicatorReady(false);
      return;
    }

    setIndicatorLeft(tab.offsetLeft + tab.offsetWidth / 2 - INDICATOR_WIDTH / 2);
    setIndicatorReady(true);
  }, [activeIndex]);

  useLayoutEffect(() => {
    measureIndicator();
    tabRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, activeIndex, measureIndicator, visibleTabs.length]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const tab = tabRefs.current[activeIndex];
    if (!container || !tab || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      measureIndicator();
    });
    observer.observe(container);
    observer.observe(tab);
    // The row is centred, so any change in its width moves every tab.
    if (rowRef.current) observer.observe(rowRef.current);
    return () => observer.disconnect();
  }, [activeIndex, measureIndicator, visibleTabs.length]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="Project sections"
      className="relative w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-ink transition-[left,opacity] duration-200 ease-out',
          indicatorReady ? 'opacity-100' : 'opacity-0',
        )}
        style={{ width: INDICATOR_WIDTH, left: indicatorLeft }}
      />
      <div ref={rowRef} className="mx-auto flex w-max flex-row gap-4">
        {visibleTabs.map((tab, index) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(tab.id)}
              className="relative px-3 pb-3 pt-1 active:opacity-90"
            >
              <span
                className={cn(
                  'text-sm transition-colors duration-200',
                  selected ? 'font-bold text-ink' : 'font-semibold text-subtle opacity-[0.55]',
                )}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}