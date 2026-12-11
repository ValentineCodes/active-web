export function isSheetMediaViewerTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-media-viewer]'));
}

/** Portaled pickers/menus that sit above a `VaulSheet` but outside `Drawer.Content`. */
export function isSheetFloatingMenuTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-sheet-floating-menu]'));
}