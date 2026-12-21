import { SkeletonCircle, SkeletonLine, SkeletonMedia } from '@/components/ui/Skeleton';

export function GistDetailBodySkeleton({
  showMediaPlaceholder = false,
}: {
  showMediaPlaceholder?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 px-5 pb-4" aria-hidden>
      <SkeletonLine className="w-full" />
      <SkeletonLine className="w-5/6" />
      <SkeletonLine className="w-4/5" />
      {showMediaPlaceholder ? <SkeletonMedia className="mt-1 rounded-2xl" /> : null}
      <SkeletonLine className="w-full" />
      <SkeletonLine className="w-2/3" />
    </div>
  );
}

export function GistDetailPageSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-28" aria-hidden>
      <header className="px-5 pb-4 pt-0">
        <SkeletonLine className="h-4 w-28" />
        <SkeletonLine className="mt-3 h-8 w-5/6" />
        <div className="mt-4 flex flex-row items-center gap-2.5">
          <SkeletonCircle className="size-8" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <SkeletonLine className="w-36" />
            <SkeletonLine className="h-3 w-24" />
          </div>
        </div>
      </header>
      <GistDetailBodySkeleton showMediaPlaceholder />
      <GistDetailBodySkeleton showMediaPlaceholder />
    </div>
  );
}