const SCROLL_DIRECTION_THRESHOLD_PX = 6;

/** Collapse on upward feed scroll; expand on downward. Stay expanded at scroll top. */
export function nextHomeHeaderCollapsed(
  scrollTop: number,
  previousScrollTop: number,
  currentCollapsed: boolean,
): boolean {
  if (scrollTop <= 0) return false;

  const delta = scrollTop - previousScrollTop;
  if (delta > SCROLL_DIRECTION_THRESHOLD_PX) return true;
  if (delta < -SCROLL_DIRECTION_THRESHOLD_PX) return false;
  return currentCollapsed;
}