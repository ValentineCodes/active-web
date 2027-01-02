/** Finger travel beyond this is a scroll, not a tap. */
const TAP_SLOP_PX = 10;

const TEXT_FIELD_SELECTOR =
  'textarea, input:not([type]), input[type="text"], input[type="search"], [contenteditable="true"]';

function isIos(): boolean {
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * Stops iOS from sliding the whole page up when a text field inside `root` is tapped.
 *
 * iOS scrolls to reveal a field it expects the keyboard to cover, and only reports the
 * new viewport afterwards, so the header visibly leaves and comes back. Focusing the
 * field while it is briefly moved to the top of the screen leaves nothing to reveal.
 */
export function preventIosFocusScroll(root: () => HTMLElement | null): () => void {
  if (!isIos()) return () => {};
  let startX = 0;
  let startY = 0;

  const onTouchStart = (event: TouchEvent) => {
    startX = event.touches[0]?.clientX ?? 0;
    startY = event.touches[0]?.clientY ?? 0;
  };

  const onTouchEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (!touch || !(event.target instanceof Element)) return;
    if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > TAP_SLOP_PX) return;
    const field = event.target.closest<HTMLElement>(TEXT_FIELD_SELECTOR);
    // A field that already has focus keeps native behaviour (caret placement, paste menu).
    if (!field || field === document.activeElement || !root()?.contains(field)) return;
    if (field.matches(':disabled, [readonly]')) return;

    event.preventDefault();
    const previousTransform = field.style.transform;
    field.style.transform = 'translateY(-2000px)';
    field.focus();
    requestAnimationFrame(() => {
      field.style.transform = previousTransform;
    });
  };

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchend', onTouchEnd, { passive: false });
  return () => {
    document.removeEventListener('touchstart', onTouchStart);
    document.removeEventListener('touchend', onTouchEnd);
  };
}
