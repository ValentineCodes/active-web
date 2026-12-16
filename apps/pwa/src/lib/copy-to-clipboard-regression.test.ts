import { afterEach, describe, expect, it, vi } from 'vitest';

import { copyTextToClipboard } from '@/lib/copy-to-clipboard';

/** Documents the sheet-menu regression: sync execCommand must run before await writeText. */
describe('copyTextToClipboard regression (group chat menu)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not await clipboard API before trying execCommand', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const execCommand = vi.fn(() => true);
    const textarea = {
      value: '',
      style: {} as CSSStyleDeclaration,
      focus: vi.fn(),
      select: vi.fn(),
      setSelectionRange: vi.fn(),
      setAttribute: vi.fn(),
    };

    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('window', { isSecureContext: true });
    vi.stubGlobal('document', {
      createElement: vi.fn(() => textarea),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand,
      getSelection: vi.fn(() => null),
    });

    await expect(copyTextToClipboard('hello from gist')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(textarea.value).toBe('hello from gist');
    expect(writeText).not.toHaveBeenCalled();
  });
});