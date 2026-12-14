export const GIST_POST_FEELS = ['info', 'angry', 'laugh', 'love', 'wow'] as const;

export type GistPostFeel = (typeof GIST_POST_FEELS)[number];

/** Facebook-style reaction set; first slot is informative (info icon) default. */
export const GIST_POST_FEEL_EMOJI: Record<Exclude<GistPostFeel, 'info'>, string> = {
  angry: '😠',
  laugh: '😂',
  love: '❤️',
  wow: '😮',
};

export const DEFAULT_GIST_POST_FEEL: GistPostFeel = 'info';

export function gistPostFeelLabel(feel: GistPostFeel): string {
  switch (feel) {
    case 'info':
      return 'Informative';
    case 'angry':
      return 'Angry';
    case 'laugh':
      return 'Haha';
    case 'love':
      return 'Love';
    case 'wow':
      return 'Wow';
  }
}