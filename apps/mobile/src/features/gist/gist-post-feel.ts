export const GIST_POST_FEELS = ['info', 'angry', 'laugh', 'love', 'wow'] as const;

export type GistPostFeel = (typeof GIST_POST_FEELS)[number];

export const GIST_POST_FEEL_EMOJI: Record<Exclude<GistPostFeel, 'info'>, string> = {
  angry: '😠',
  laugh: '😂',
  love: '❤️',
  wow: '😮',
};

export const DEFAULT_GIST_POST_FEEL: GistPostFeel = 'info';