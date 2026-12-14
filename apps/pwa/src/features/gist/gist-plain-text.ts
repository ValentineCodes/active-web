import type { JSONContent } from '@tiptap/core';

function collectText(node: JSONContent, parts: string[]) {
  if (node.type === 'text' && typeof node.text === 'string') {
    parts.push(node.text);
    return;
  }
  if (!Array.isArray(node.content)) return;
  for (const child of node.content) {
    if (typeof child === 'object' && child !== null) collectText(child, parts);
  }
}

export function gistPlainTextFromBody(body: JSONContent, maxLength = 280): string {
  const parts: string[] = [];
  collectText(body, parts);
  const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length <= maxLength) return joined;
  return `${joined.slice(0, maxLength - 1).trimEnd()}…`;
}