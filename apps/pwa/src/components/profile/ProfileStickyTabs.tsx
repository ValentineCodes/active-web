'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/lib/cn';

export type ProfileHubTab = 'requests' | 'responses' | 'projects' | 'gists';

const TABS: { id: ProfileHubTab; label: string }[] = [
  { id: 'requests', label: 'Requests' },
  { id: 'responses', label: 'Responses' },
  { id: 'projects', label: 'Projects' },
  { id: 'gists', label: 'Gists' },
];

const INDICATOR_WIDTH = 28;

export function ProfileStickyTabs({
  active,
  onChange,
  activeDots,
}: {
  active: ProfileHubTab;
  onChange: (tab: ProfileHubTab) => void;
  /** Tabs with something active in them. */
  activeDots?: Partial<Record<ProfileHubTab, boolean>>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicatorLeft, setIndicatorLeft] = useState(0);
  const [indicatorReady, setIndicatorReady] = useState(false);
  const [indicatorMotionEnabled, setIndicatorMotionEnabled] = useState(false);

  const activeIndex = Math.max(
    0,
    TABS.findIndex((tab) => tab.id === active),
  );

  const measureIndicator = useCallback(() => {
    const container = containerRef.current;
    const tab = tabRefs.current[activeIndex];
    if (!container || !tab) {
      setIndicatorReady(false);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const tabRect = tab.getBoundingClientRect();
    const center = tabRect.left - containerRect.left + tabRect.width / 2;
    setIndicatorLeft(center - INDICATOR_WIDTH / 2);
    setIndicatorReady(true);
  }, [activeIndex]);

  useLayoutEffect(() => {
    measureIndicator();
    if (!indicatorMotionEnabled && typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => setIndicatorMotionEnabled(true));
    }
  }, [active, activeIndex, indicatorMotionEnabled, measureIndicator]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const tab = tabRefs.current[activeIndex];
    if (!container || !tab || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      measureIndicator();
    });
    observer.observe(container);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [activeIndex, measureIndicator]);

  return (
    <div className="sticky top-0 z-10 -mx-5 w-auto border-b border-hairline/35 bg-canvas">
      <div
        ref={containerRef}
        role="tablist"
        aria-label="Profile activity"
        className="relative flex w-full flex-row justify-around px-5"
      >
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-brand duration-200 ease-out',
            indicatorMotionEnabled ? 'transition-[left,opacity]' : 'transition-none',
            indicatorReady ? 'opacity-100' : 'opacity-0',
          )}
          style={{ width: INDICATOR_WIDTH, left: indicatorLeft }}
        />
        {TABS.map((tab, index) => {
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
              className="relative min-h-11 py-2 text-center active:opacity-90"
            >
              <span
                className={cn(
                  'whitespace-nowrap text-sm font-semibold',
                  selected ? 'text-ink' : 'text-muted',
                )}
              >
                {tab.label}
              </span>
              {activeDots?.[tab.id] ? (
                // Out of flow, so it never shifts the tabs or their underline.
                <span className="absolute -right-2.5 top-2.5 h-2 w-2 rounded-full bg-active">
                  <span className="sr-only">, active</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}