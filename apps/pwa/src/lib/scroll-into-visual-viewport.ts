import { KEYBOARD_STICKY_ROOT_ATTR } from '@/lib/use-visual-viewport-keyboard-inset';

const DEFAULT_GAP_PX = 12;
const KEYBOARD_TRACK_MS = 450;

function stickyFooterTopPx(element: HTMLElement): number | null {
  const root = element.closest(`[${KEYBOARD_STICKY_ROOT_ATTR}]`);
  if (!root) return null;
  const footer = root.querySelector('footer');
  if (!(footer instanceof HTMLElement)) return null;
  return footer.getBoundingClientRect().top;
}

function findScrollParent(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent) {
    const { overflowY } = getComputedStyle(parent);
    const scrollable =
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      parent.scrollHeight > parent.clientHeight + 1;
    if (scrollable) return parent;
    parent = parent.parentElement;
  }
  return null;
}

function visibleViewportBounds(extraBottomObstructionPx: number, capBottomPx: number | null) {
  const vv = window.visualViewport;
  let top = 0;
  let bottom = window.innerHeight - extraBottomObstructionPx;
  if (vv) {
    top = vv.offsetTop;
    bottom = vv.offsetTop + vv.height - extraBottomObstructionPx;
  }
  if (capBottomPx !== null) {
    bottom = Math.min(bottom, capBottomPx);
  }
  return { top, bottom };
}

/** Keeps `element` inside the visual viewport (above the software keyboard). */
export function scrollElementIntoVisualViewport(
  element: HTMLElement,
  options?: { gapPx?: number; extraBottomObstructionPx?: number },
) {
  const gap = options?.gapPx ?? DEFAULT_GAP_PX;
  const extraBottom = options?.extraBottomObstructionPx ?? 0;
  const footerTop = stickyFooterTopPx(element);
  const capBottom =
    footerTop !== null ? footerTop - gap : null;
  const { top: visibleTop, bottom: visibleBottom } = visibleViewportBounds(extraBottom, capBottom);
  const rect = element.getBoundingClientRect();

  if (rect.top >= visibleTop + gap && rect.bottom <= visibleBottom - gap) {
    return;
  }

  const scrollParent = findScrollParent(element);
  if (scrollParent) {
    if (rect.bottom > visibleBottom - gap) {
      scrollParent.scrollTop += rect.bottom - (visibleBottom - gap);
    } else if (rect.top < visibleTop + gap) {
      scrollParent.scrollTop -= visibleTop + gap - rect.top;
    }
    return;
  }

  element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

/** Re-scroll while the keyboard animates (visual viewport resize). */
export function trackScrollIntoVisualViewport(
  element: HTMLElement,
  options?: { gapPx?: number; extraBottomObstructionPx?: number; durationMs?: number },
) {
  const durationMs = options?.durationMs ?? KEYBOARD_TRACK_MS;
  const tick = () => scrollElementIntoVisualViewport(element, options);

  tick();
  requestAnimationFrame(tick);

  const started = performance.now();
  const frame = () => {
    tick();
    if (performance.now() - started < durationMs) {
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);

  const vv = window.visualViewport;
  if (!vv) return () => {};

  const onChange = () => tick();
  vv.addEventListener('resize', onChange);
  vv.addEventListener('scroll', onChange);
  const timer = window.setTimeout(() => {
    vv.removeEventListener('resize', onChange);
    vv.removeEventListener('scroll', onChange);
    tick();
  }, durationMs + 80);

  return () => {
    vv.removeEventListener('resize', onChange);
    vv.removeEventListener('scroll', onChange);
    window.clearTimeout(timer);
  };
}