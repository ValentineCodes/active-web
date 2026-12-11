'use client';

import * as CheckboxPrimitive from '@radix-ui/react-checkbox';

import { cn } from '@/lib/cn';

export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  readOnly,
  className,
  id,
  'aria-hidden': ariaHidden,
}: {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** Visual-only state (e.g. menu row indicator); parent handles toggling. */
  readOnly?: boolean;
  className?: string;
  id?: string;
  'aria-hidden'?: boolean;
}) {
  return (
    <CheckboxPrimitive.Root
      id={id}
      checked={checked}
      defaultChecked={defaultChecked}
      disabled={disabled}
      aria-hidden={ariaHidden}
      tabIndex={readOnly ? -1 : undefined}
      onCheckedChange={
        readOnly
          ? undefined
          : (state) => onCheckedChange?.(state === true)
      }
      onClick={
        readOnly
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
            }
          : undefined
      }
      className={cn(
        'flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border border-hairline bg-elevated',
        'transition-[background-color,border-color,transform] duration-200 ease-out',
        'data-[state=checked]:border-active data-[state=checked]:bg-active',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-active focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
        !readOnly &&
          !disabled &&
          'active:scale-[0.9] active:transition-[transform,background-color,border-color] active:duration-75',
        readOnly && 'pointer-events-none data-disabled:opacity-100',
        disabled && !readOnly && 'opacity-50',
        className,
      )}
    >
      <CheckboxPrimitive.Indicator className="flex animate-checkbox-check items-center justify-center text-on-brand">
        <svg
          width={14}
          height={14}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
          className="block"
        >
          <path
            d="M5 13l4 4L19 7"
            pathLength={1}
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-checkbox-check-draw"
          />
        </svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}