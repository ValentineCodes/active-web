import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  homeGreetingToastMessage,
  markHomeGreetingToastShown,
  shouldShowHomeGreetingToast,
} from '@/features/home/home-greeting-toast';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('home greeting toast', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows once per session and once per period per day', () => {
    const morning = new Date('2026-03-15T08:30:00');
    vi.setSystemTime(morning);

    expect(shouldShowHomeGreetingToast(morning)).toBe(true);
    markHomeGreetingToastShown(morning);
    expect(shouldShowHomeGreetingToast(morning)).toBe(false);

    vi.stubGlobal('sessionStorage', createMemoryStorage());
    const laterMorning = new Date('2026-03-15T11:00:00');
    vi.setSystemTime(laterMorning);
    expect(shouldShowHomeGreetingToast(laterMorning)).toBe(false);

    const afternoon = new Date('2026-03-15T14:00:00');
    vi.setSystemTime(afternoon);
    expect(shouldShowHomeGreetingToast(afternoon)).toBe(true);

    markHomeGreetingToastShown(afternoon);
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    expect(shouldShowHomeGreetingToast(afternoon)).toBe(false);
  });

  it('resets period tracking on a new local day', () => {
    const dayOne = new Date('2026-03-15T08:00:00');
    markHomeGreetingToastShown(dayOne);

    const dayTwo = new Date('2026-03-16T08:00:00');
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    expect(shouldShowHomeGreetingToast(dayTwo)).toBe(true);
  });

  it('formats signed-in and guest copy', () => {
    vi.setSystemTime(new Date('2026-03-15T08:00:00'));
    expect(homeGreetingToastMessage('Ada Lovelace')).toBe('Good morning, Ada');
    expect(homeGreetingToastMessage(null)).toBe('Good morning');
  });
});