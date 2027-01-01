/** Order is the order shown in the picker. */
export const GIST_POST_FEELS = [
  'info',
  'laugh',
  'love',
  'crying',
  'angry',
  'celebrate',
  'happy',
  'wow',
  'thinking',
  'sad',
  'scared',
] as const;

export type GistPostFeel = (typeof GIST_POST_FEELS)[number];

/** Facebook-style reaction set; first slot is informative (idea icon) default. */
export const GIST_POST_FEEL_EMOJI: Record<Exclude<GistPostFeel, 'info'>, string> = {
  happy: '😊',
  love: '❤️',
  laugh: '😂',
  wow: '😮',
  celebrate: '🥳',
  thinking: '🤔',
  sad: '😔',
  crying: '😭',
  scared: '😨',
  angry: '😠',
};

export const DEFAULT_GIST_POST_FEEL: GistPostFeel = 'info';

const LABELS: Record<GistPostFeel, string> = {
  info: 'Informative',
  happy: 'Happy',
  love: 'Love',
  laugh: 'Haha',
  wow: 'Wow',
  celebrate: 'Celebrate',
  thinking: 'Thinking',
  sad: 'Sad',
  crying: 'Crying',
  scared: 'Scared',
  angry: 'Angry',
};

export function gistPostFeelLabel(feel: GistPostFeel): string {
  return LABELS[feel];
}
