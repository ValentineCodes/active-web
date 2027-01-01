/** Glow colours for posts without media. Light and dark are the same hue. */
const GLOW_PALETTE = [
  { light: '#1FA35A', dark: '#4ADE80' }, // green
  { light: '#0F9D8F', dark: '#2DD4BF' }, // teal
  { light: '#0E8FC2', dark: '#38BDF8' }, // sky
  { light: '#2F6FDB', dark: '#60A5FA' }, // blue
  { light: '#6D4AE0', dark: '#A78BFA' }, // violet
  { light: '#B83FC4', dark: '#E879F9' }, // magenta
  { light: '#DB3F7D', dark: '#F472B6' }, // pink
  { light: '#DC4348', dark: '#F87171' }, // red
  { light: '#DD6B1F', dark: '#FB923C' }, // orange
  { light: '#C08A0A', dark: '#FBBF24' }, // amber
] as const;

/** The same post id always gets the same colour. */
export function homeFeedGlowColor(postId: string, dark: boolean): string {
  let hash = 0;
  for (let index = 0; index < postId.length; index += 1) {
    hash = (Math.imul(hash, 31) + postId.charCodeAt(index)) >>> 0;
  }
  const entry = GLOW_PALETTE[hash % GLOW_PALETTE.length] ?? GLOW_PALETTE[0];
  return dark ? entry.dark : entry.light;
}
