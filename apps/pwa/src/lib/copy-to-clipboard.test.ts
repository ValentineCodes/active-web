import { afterEach, describe, expect, it, vi } from 'vitest';

import { copyTextToClipboardSync } from '@/lib/copy-to-clipboard';

describe('copyTextToClipboardSync', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('copies via execCommand when available', () => {
    const execCommand = vi.fn(() => true);
    const textarea = {
      value: '',
      style: {} as CSSStyleDeclaration,
      focus: vi.fn(),
      select: vi.fn(),
      setSelectionRange: vi.fn(),
      setAttribute: vi.fn(),
    };
    const body = { appendChild: vi.fn(), removeChild: vi.fn() };
    vi.stubGlobal('document', {
      createElement: vi.fn(() => textarea),
      body,
      execCommand,
      getSelection: vi.fn(() => null),
    });

    expect(copyTextToClipboardSync('https://active.app/request/abc')).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(body.appendChild).toHaveBeenCalled();
  });

  it('returns false when execCommand fails', () => {
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        value: '',
        style: {},
        focus: vi.fn(),
        select: vi.fn(),
        setSelectionRange: vi.fn(),
        setAttribute: vi.fn(),
      })),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn(() => false),
      getSelection: vi.fn(() => null),
    });

    expect(copyTextToClipboardSync('https://example.com')).toBe(false);
  });
});