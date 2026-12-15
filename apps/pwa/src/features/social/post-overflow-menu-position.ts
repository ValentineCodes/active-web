export type PostOverflowPanelPosition = {
  top: number;
  right: number;
};

type AnchorRect = Pick<DOMRect, 'top' | 'bottom' | 'right'>;

/** Fixed overflow panel placement under the trigger, flipping above when near the viewport bottom. */
export function postOverflowPanelPosition(
  anchor: AnchorRect,
  panelHeight: number,
  viewport: { width: number; height: number },
  options?: { gap?: number; padding?: number },
): PostOverflowPanelPosition {
  const gap = options?.gap ?? 4;
  const padding = options?.padding ?? 8;
  const right = Math.max(padding, viewport.width - anchor.right);
  let top = anchor.bottom + gap;

  if (panelHeight > 0 && top + panelHeight > viewport.height - padding) {
    const aboveTop = anchor.top - gap - panelHeight;
    top =
      aboveTop >= padding
        ? aboveTop
        : Math.max(padding, viewport.height - padding - panelHeight);
  }

  return { top, right };
}