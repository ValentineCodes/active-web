import { StarRating } from '@/components/ui/Stars';

/** Rating with the completion rate beside it, under a person's name. */
export function ProfileRatingLine({
  ratingAverage,
  ratingCount,
  completionPercent,
}: {
  ratingAverage: number | null;
  ratingCount: number;
  completionPercent: number | null;
}) {
  const hasRating = ratingCount > 0 && ratingAverage !== null;
  if (!hasRating && completionPercent === null) return null;
  return (
    <div className="flex flex-row flex-wrap items-center gap-1.5">
      {hasRating ? <StarRating average={ratingAverage} count={ratingCount} size="md" /> : null}
      {hasRating && completionPercent !== null ? (
        <span className="text-sm text-subtle">·</span>
      ) : null}
      {completionPercent !== null ? (
        <span className="text-sm text-muted">{completionPercent}% completion</span>
      ) : null}
    </div>
  );
}
