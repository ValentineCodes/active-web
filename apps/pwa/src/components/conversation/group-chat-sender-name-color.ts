/** Muted, distinct label colors (no brand green). Readable on light and dark chat canvas. */
export const GROUP_CHAT_SENDER_NAME_COLORS = [
  '#0d9488',
  '#e07a5f',
  '#d97706',
  '#7c3aed',
  '#0284c7',
  '#db2777',
  '#4f46e5',
  '#c026d3',
  '#ea580c',
  '#0891b2',
] as const;

function senderColorIndex(userId: string, paletteLength: number): number {
  let hash = 0;
  for (let index = 0; index < userId.length; index += 1) {
    hash = (hash * 31 + userId.charCodeAt(index)) >>> 0;
  }
  return hash % paletteLength;
}

export function groupChatSenderNameColor(userId: string): string {
  const palette = GROUP_CHAT_SENDER_NAME_COLORS;
  return palette[senderColorIndex(userId, palette.length)] ?? palette[0];
}