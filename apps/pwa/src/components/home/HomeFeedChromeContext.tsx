'use client';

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
  const pad = HOME_FEED_POSTCARD_ROW_PAD_PX;
  const action = HOME_FEED_POSTCARD_ACTION_PX;
  const gap = HOME_FEED_POSTCARD_ACTION_GAP_PX;
  const rowTop = 0;
  const actionTop = rowTop + pad;
  const rowHeight = pad * 2 + action;
  const overflowRight = pad;
  const muteRight = pad + action + gap;
  const profileRight = muteRight + HOME_FEED_POSTCARD_MUTE_PX + gap;
  const muteTop = actionTop + (action - HOME_FEED_POSTCARD_MUTE_PX) / 2;

  return {
    transitionClass: '',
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