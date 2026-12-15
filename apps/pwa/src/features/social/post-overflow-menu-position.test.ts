import { describe, expect, it } from 'vitest';

import { postOverflowPanelPosition } from '@/features/social/post-overflow-menu-position';

const viewport = { width: 390, height: 844 };
const anchorLow = { top: 720, bottom: 760, right: 360 };
const gap = 4;

describe('postOverflowPanelPosition', () => {
  it('places the panel below the anchor when there is room', () => {
    const position = postOverflowPanelPosition(
      { top: 100, bottom: 140, right: 360 },
      200,
      viewport,
    );
    expect(position).toEqual({ top: 144, right: 30 });
  });

  it('flips above the anchor when the panel would overflow the bottom', () => {
    const panelHeight = 220;
    const position = postOverflowPanelPosition(anchorLow, panelHeight, viewport, { gap });
    expect(position.top).toBe(anchorLow.top - gap - panelHeight);
    expect(position.right).toBe(30);
  });

  it('clamps inside the viewport when neither above nor below fully fits', () => {
    const panelHeight = viewport.height - 16;
    const position = postOverflowPanelPosition(anchorLow, panelHeight, viewport);
    expect(position.top).toBe(8);
  });
});