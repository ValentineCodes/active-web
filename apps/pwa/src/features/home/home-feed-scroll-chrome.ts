const SCROLL_DIRECTION_THRESHOLD_PX = 6;
const AT_SCROLL_END_PX = 2;

/**
 * Collapse while scrolling down, including at the end of the list.
 * Reveal only while scrolling up. Stay revealed at the top.
 * `maxScrollTop` is scrollHeight - clientHeight. When the bar's own collapse
 * shrinks that max and the browser clamps scrollTop, the position is still
 * the end of the list and must stay collapsed.
 */
export function nextHomeHeaderCollapsed(
  scrollTop: number,
  previousScrollTop: number,
  currentCollapsed: boolean,
  maxScrollTop?: number,
  previousMaxScrollTop?: number,
): boolean {
  if (scrollTop <= 0) return false;
  if (maxScrollTop != null && maxScrollTop > 0 && scrollTop >= maxScrollTop - AT_SCROLL_END_PX) {
    return true;
  }

  const delta = scrollTop - previousScrollTop;
  const viewportGrewWhilePinnedToEnd =
    currentCollapsed &&
    delta < 0 &&
    previousMaxScrollTop != null &&
    previousMaxScrollTop > 0 &&
    maxScrollTop != null &&
    maxScrollTop < previousMaxScrollTop &&
    previousScrollTop >= previousMaxScrollTop - AT_SCROLL_END_PX;
  if (viewportGrewWhilePinnedToEnd) return true;

  if (delta > SCROLL_DIRECTION_THRESHOLD_PX) return true;
  if (delta < -SCROLL_DIRECTION_THRESHOLD_PX) return false;
  return currentCollapsed;
}