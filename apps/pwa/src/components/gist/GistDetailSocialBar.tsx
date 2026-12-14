'use client';

import { IconButton } from '@/components/ui/IconButton';
import { useGistFloatingToolbarBottomPx } from '@/features/gist/gist-floating-toolbar-layout';
import { cn } from '@/lib/cn';

const GIST_DETAIL_SOCIAL_ICON_SIZE = 24;

type Props = {
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
};

export function GistDetailSocialBar({ onLike, onComment, onShare }: Props) {
  const bottomOffset = useGistFloatingToolbarBottomPx();

  return (
    <div
      className="gist-floating-toolbar-anchor pointer-events-none fixed inset-x-0 z-40 flex justify-center px-2"
      style={{ bottom: bottomOffset }}
    >
      <div
        className={cn(
          'gist-floating-toolbar-inner pointer-events-auto flex w-fit flex-row items-center gap-6',
          'rounded-full border border-hairline/40 bg-elevated/90 px-2 py-1',
        )}
      >
        <IconButton
          icon="heart-outline"
          size={36}
          iconSize={GIST_DETAIL_SOCIAL_ICON_SIZE}
          accessibilityLabel="Like gist"
          onClick={onLike}
        />
        <IconButton
          icon="chatbubble-outline"
          size={36}
          iconSize={GIST_DETAIL_SOCIAL_ICON_SIZE}
          accessibilityLabel="Comment on gist"
          onClick={onComment}
        />
        <IconButton
          icon="share-outline"
          size={36}
          iconSize={GIST_DETAIL_SOCIAL_ICON_SIZE}
          accessibilityLabel="Share gist"
          onClick={onShare}
        />
      </div>
    </div>
  );
}