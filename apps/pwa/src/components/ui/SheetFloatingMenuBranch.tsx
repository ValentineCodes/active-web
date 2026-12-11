'use client';

import { useComposedRefs } from '@radix-ui/react-compose-refs';
import { DismissableLayerBranch } from '@radix-ui/react-dismissable-layer';
import { useFocusScopeBranch } from '@radix-ui/react-focus-scope';
import {
  forwardRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';

/**
 * Wraps UI portaled outside `Drawer.Content` so Vaul/Radix still treat it as
 * part of the open sheet (pointer + focus trap branches).
 */
export const SheetFloatingMenuBranch = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<'div'> & { children: ReactNode }
>(function SheetFloatingMenuBranch({ children, ...props }, forwardedRef) {
  const [branchNode, setBranchNode] = useState<HTMLDivElement | null>(null);
  useFocusScopeBranch(branchNode);
  const composedRef = useComposedRefs(forwardedRef, setBranchNode);

  return (
    <DismissableLayerBranch ref={composedRef} {...props}>
      {children}
    </DismissableLayerBranch>
  );
});