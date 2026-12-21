'use client';

import { type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/cn';

/** Matches {@link ProfileEditField} inputs (borderless surface fill). */
export const textInputSurfaceClassName =
  'rounded-2xl bg-surface px-4 py-4 text-base text-ink outline-none placeholder:text-subtle';

type BaseProps = {
  label: string;
  hint?: string;
  error?: string | null;
  counterMax?: number;
};

function FieldMeta({
  error,
  hint,
  counterMax,
  length,
}: {
  error?: string | null;
  hint?: string;
  counterMax?: number;
  length: number;
}) {
  return (
    <div className="flex flex-row justify-between gap-4">
      <p className={cn('flex-1 text-sm', error ? 'text-danger' : 'text-muted')} role={error ? 'alert' : undefined}>
        {error ?? hint ?? ''}
      </p>
      {counterMax != null ? (
        <p className="text-sm text-muted">
          {length} / {counterMax}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  counterMax,
  className = '',
  ...inputProps
}: BaseProps & InputHTMLAttributes<HTMLInputElement>) {
  const length = typeof inputProps.value === 'string' ? inputProps.value.length : 0;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-ink">{label}</label>
      <input
        {...inputProps}
        aria-label={label}
        placeholder={inputProps.placeholder}
        className={cn(textInputSurfaceClassName, error && 'bg-danger-soft', className)}
      />
      <FieldMeta error={error} hint={hint} counterMax={counterMax} length={length} />
    </div>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  counterMax,
  className = '',
  ...inputProps
}: BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const length = typeof inputProps.value === 'string' ? inputProps.value.length : 0;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-ink">{label}</label>
      <textarea
        {...inputProps}
        aria-label={label}
        className={cn(
          'min-h-24 resize-none',
          textInputSurfaceClassName,
          error && 'bg-danger-soft',
          className,
        )}
      />
      <FieldMeta error={error} hint={hint} counterMax={counterMax} length={length} />
    </div>
  );
}