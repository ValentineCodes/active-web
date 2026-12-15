import Link from '@/components/AppLink';

import { GistPostFeelGlyph } from '@/components/gist/GistPostFeelGlyph';
import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { formatAgo } from '@/lib/format';
import { cn } from '@/lib/cn';

export function ProfileGistCard({
  title,
  summary,
  feel,
  postedAt,
  to,
}: {
  title: string;
  summary: string;
  feel: GistPostFeel;
  postedAt: string;
  to: string;
}) {
  const snippet = summary.trim();

  return (
    <Link
      href={to}
      className={cn(
        'shadow-card flex flex-row gap-3 rounded-2xl border border-hairline bg-elevated p-4 active:opacity-90',
      )}
    >
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface ring-1 ring-hairline"
        aria-hidden
      >
        <GistPostFeelGlyph feel={feel} size={24} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="line-clamp-2 text-lg font-bold leading-6 text-ink">{title}</p>
        {snippet ? (
          <p className="line-clamp-2 text-sm leading-5 text-muted">{snippet}</p>
        ) : null}
        <time className="text-xs font-semibold text-muted" dateTime={postedAt}>
          {formatAgo(postedAt)}
        </time>
      </div>
    </Link>
  );
}