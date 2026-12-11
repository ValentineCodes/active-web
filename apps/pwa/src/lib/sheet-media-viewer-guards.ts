export function isSheetMediaViewerTarget(target: EventTarget | null): boolean {
  const element = outsideEventElement(target);
  return Boolean(element?.closest('[data-media-viewer]'));
}

/** Portaled pickers/menus that sit above a `VaulSheet` but outside `Drawer.Content`. */
export function isSheetFloatingMenuTarget(target: EventTarget | null): boolean {
  const element = outsideEventElement(target);
  return Boolean(element?.closest('[data-sheet-floating-menu]'));
}

function outsideEventElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target && typeof target === 'object' && 'detail' in target) {
    const originalTarget = (target as { detail?: { originalEvent?: Event } }).detail?.originalEvent
      ?.target;
    if (originalTarget instanceof Element) return originalTarget;
  }
  return null;
}