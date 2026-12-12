'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

/** Postcard chrome sits here when the main header is collapsed. */
export const HOME_FEED_COLLAPSED_CHROME_TOP_PX = 8;

type HomeFeedChromeContextValue = {
  headerCollapsed: boolean;
  setHeaderCollapsed: Dispatch<SetStateAction<boolean>>;
  registerHeaderHeight: (heightPx: number) => void;
  headerHeightPx: number;
  postcardHeaderTopPx: number;
  mainHeaderTranslatePx: number;
};

const HomeFeedChromeContext = createContext<HomeFeedChromeContextValue | null>(null);

function readSafeAreaTopPx(): number {
  if (typeof window === 'undefined') return HOME_FEED_COLLAPSED_CHROME_TOP_PX;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('env(safe-area-inset-top)');
  const parsed = Number.parseFloat(raw);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return HOME_FEED_COLLAPSED_CHROME_TOP_PX;
}

export function HomeFeedChromeProvider({ children }: { children: ReactNode }) {
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [headerHeightPx, setHeaderHeightPx] = useState(0);

  const registerHeaderHeight = useCallback((heightPx: number) => {
    if (heightPx > 0) setHeaderHeightPx(heightPx);
  }, []);

  const collapsedTopPx = useMemo(
    () => Math.max(HOME_FEED_COLLAPSED_CHROME_TOP_PX, readSafeAreaTopPx()),
    [headerCollapsed, headerHeightPx],
  );

  const postcardHeaderTopPx = headerCollapsed
    ? collapsedTopPx
    : headerHeightPx > 0
      ? headerHeightPx
      : collapsedTopPx;

  const mainHeaderTranslatePx =
    headerCollapsed && headerHeightPx > 0
      ? -(headerHeightPx - collapsedTopPx)
      : 0;

  const value = useMemo(
    () => ({
      headerCollapsed,
      setHeaderCollapsed,
      registerHeaderHeight,
      headerHeightPx,
      postcardHeaderTopPx,
      mainHeaderTranslatePx,
    }),
    [
      headerCollapsed,
      headerHeightPx,
      mainHeaderTranslatePx,
      postcardHeaderTopPx,
      registerHeaderHeight,
    ],
  );

  return <HomeFeedChromeContext.Provider value={value}>{children}</HomeFeedChromeContext.Provider>;
}

export function useHomeFeedChrome() {
  const context = useContext(HomeFeedChromeContext);
  if (!context) {
    throw new Error('useHomeFeedChrome must be used within HomeFeedChromeProvider');
  }
  return context;
}

/** Chrome motion tokens shared by overlay header and postcard rows. */
export const homeFeedChromeTransitionClass = 'transition-[transform,top] duration-300 ease-out';

/** Shared postcard action row — matches p-4 padding and h-10 overflow control. */
/** Clears floating tab bar — aligned with tokens.css (--home-feed-card-*). */
export const HOME_FEED_CARD_TOUCH_BOTTOM_CLASS = 'bottom-[var(--home-feed-card-touch-bottom)]';
export const HOME_FEED_CARD_DETAILS_OVERLAY_CLASS =
  'pointer-events-none absolute inset-x-0 bottom-[var(--home-feed-card-details-bottom)] z-[2] flex flex-col gap-3 px-4 pt-6';

export const HOME_FEED_POSTCARD_ROW_PAD_PX = 16;
export const HOME_FEED_POSTCARD_ACTION_PX = 40;
export const HOME_FEED_POSTCARD_MUTE_PX = 32;
export const HOME_FEED_POSTCARD_ACTION_GAP_PX = 8;

export type HomeFeedPostcardRowLayout = {
  transitionClass: string;
  profile: { top: number; height: number; paddingLeft: number; paddingRight: number };
  overflow: { actionTop: number; actionRight: number };
  mute: { actionTop: number; actionRight: number };
};

export function useHomeFeedPostcardRowLayout(): HomeFeedPostcardRowLayout {
  const { postcardHeaderTopPx } = useHomeFeedChrome();
  const pad = HOME_FEED_POSTCARD_ROW_PAD_PX;
  const action = HOME_FEED_POSTCARD_ACTION_PX;
  const gap = HOME_FEED_POSTCARD_ACTION_GAP_PX;
  const rowTop = postcardHeaderTopPx;
  const actionTop = rowTop + pad;
  const rowHeight = pad * 2 + action;
  const overflowRight = pad;
  const muteRight = pad + action + gap;
  const profileRight = muteRight + HOME_FEED_POSTCARD_MUTE_PX + gap;
  const muteTop = actionTop + (action - HOME_FEED_POSTCARD_MUTE_PX) / 2;

  return {
    transitionClass: homeFeedChromeTransitionClass,
    profile: {
      top: rowTop,
      height: rowHeight,
      paddingLeft: pad,
      paddingRight: profileRight,
    },
    overflow: { actionTop, actionRight: overflowRight },
    mute: { actionTop: muteTop, actionRight: muteRight },
  };
}