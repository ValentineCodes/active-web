'use client';

import { IconButton } from '@/components/ui/IconButton';
import { OcticonIconButton } from '@/components/ui/OcticonIcon';
import type { GistViewerReaction } from '@/features/gist/gist-viewer-reaction';
import { useGistFloatingToolbarBottomPx } from '@/features/gist/gist-floating-toolbar-layout';
import { cn } from '@/lib/cn';
import { formatSocialReactionCount } from '@/lib/format';
import { useColors } from '@/theme/ThemeProvider';

const GIST_DETAIL_SOCIAL_ICON_SIZE = 24;

function ReactionCount({ value, color }: { value: number; color: string }) {
  if (value <= 0) return null;
  return (
    <span
      className="-ml-1 min-w-[1ch] text-sm font-medium leading-none tabular-nums"
      style={{ color }}
      aria-hidden
    >
      {formatSocialReactionCount(value)}
    </span>
  );
}

type Props = {
  reaction: GistViewerReaction | null;
  likeCount: number;
  dislikeCount: number;
  chatParticipantCount: number;
  onReaction: (reaction: GistViewerReaction) => void;
  onChat: () => void;
  onShare: () => void;
};

export function GistDetailSocialBar({
  reaction,
  likeCount,
  dislikeCount,
  chatParticipantCount,
  onReaction,
  onChat,
  onShare,
}: Props) {
  const colors = useColors();
  const bottomOffset = useGistFloatingToolbarBottomPx();
  const likeColor = reaction === 'like' ? colors.active : colors.muted;
  const dislikeColor = reaction === 'dislike' ? colors.danger : colors.muted;

  return (
    <div
      className="gist-floating-toolbar-anchor pointer-events-none fixed inset-x-0 z-40 flex justify-center px-2"
      style={{ bottom: bottomOffset }}
    >
      <div
        className={cn(
          'gist-floating-toolbar-inner pointer-events-auto flex w-fit flex-row items-center gap-6',
          'rounded-full border border-hairline bg-elevated px-2 py-1 shadow-lg',
        )}
      >
        <div className="flex items-center gap-0.5">
          <OcticonIconButton
            name="thumbsup"
            size={36}
            iconSize={GIST_DETAIL_SOCIAL_ICON_SIZE}
            iconColor={reaction === 'like' ? colors.active : colors.ink}
            accessibilityLabel={reaction === 'like' ? 'Remove like' : 'Like gist'}
            onClick={() => onReaction('like')}
          />
          <ReactionCount value={likeCount} color={likeColor} />
        </div>
        <div className="flex items-center gap-0.5">
          <OcticonIconButton
            name="thumbsdown"
            size={36}
            iconSize={GIST_DETAIL_SOCIAL_ICON_SIZE}
            iconColor={reaction === 'dislike' ? colors.danger : colors.ink}
            accessibilityLabel={reaction === 'dislike' ? 'Remove dislike' : 'Dislike gist'}
            onClick={() => onReaction('dislike')}
          />
          <ReactionCount value={dislikeCount} color={dislikeColor} />
        </div>
        <div className="flex items-center gap-0.5">
          <IconButton
            icon="chatbubbles-outline"
            size={36}
            iconSize={GIST_DETAIL_SOCIAL_ICON_SIZE}
            accessibilityLabel="Open gist chat"
            onClick={onChat}
          />
          <ReactionCount value={chatParticipantCount} color={colors.muted} />
        </div>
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