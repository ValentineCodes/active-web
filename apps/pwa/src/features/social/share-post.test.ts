import { afterEach, describe, expect, it, vi } from 'vitest';

import * as clipboard from '@/lib/copy-to-clipboard';

import { copyPostShareUrl, postShareUrl, sharePostListing } from '@/features/social/share-post';

describe('postShareUrl', () => {
  it('builds request paths', () => {
    expect(postShareUrl('request', 'id-1')).toMatch(/\/request\/id-1$/);
  });
});

describe('sharePostListing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('does not call onCopied when copy fails after unavailable web share', async () => {
    vi.stubGlobal('navigator', { share: undefined });
    vi.spyOn(clipboard, 'copyTextToClipboardSync').mockReturnValue(false);
    vi.spyOn(clipboard, 'copyTextToClipboard').mockResolvedValue(false);

    const onCopied = vi.fn();
    await expect(
      sharePostListing({
        entity: 'request',
        entityId: 'x',
        title: 'T',
        onCopied,
      }),
    ).rejects.toThrow('Could not copy link');
    expect(onCopied).not.toHaveBeenCalled();
  });

  it('uses sync copy without web share in the same turn', async () => {
    vi.stubGlobal('navigator', {});
    const sync = vi.spyOn(clipboard, 'copyTextToClipboardSync').mockReturnValue(true);
    const onCopied = vi.fn();

    await sharePostListing({
      entity: 'project',
      entityId: 'p',
      title: 'T',
      onCopied,
    });

    expect(sync).toHaveBeenCalled();
    expect(onCopied).toHaveBeenCalledOnce();
  });
});

describe('copyPostShareUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prefers sync copy', async () => {
    const sync = vi.spyOn(clipboard, 'copyTextToClipboardSync').mockReturnValue(true);
    await expect(copyPostShareUrl('request', 'abc')).resolves.toBe(true);
    expect(sync).toHaveBeenCalled();
  });
});