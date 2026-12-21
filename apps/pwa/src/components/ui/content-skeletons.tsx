import { SkeletonBlock, SkeletonCircle, SkeletonLine } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';

const SERVICE_LIST_HEIGHT_PX = 168;

export function ProfileServicesPickerSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <div className="flex flex-row flex-wrap gap-2">
        <SkeletonBlock className="h-9 w-24 rounded-full" />
        <SkeletonBlock className="h-9 w-28 rounded-full" />
      </div>
      <SkeletonBlock className="h-14 w-full rounded-2xl" />
      <ServiceChipGridSkeleton />
    </div>
  );
}

function ServiceChipGridSkeleton() {
  return (
    <div className="overflow-hidden" style={{ height: SERVICE_LIST_HEIGHT_PX }}>
      <div
        className="flex w-max flex-col flex-wrap content-start gap-2"
        style={{ height: SERVICE_LIST_HEIGHT_PX }}
      >
        {Array.from({ length: 12 }, (_, index) => (
          <SkeletonBlock key={index} className="h-9 w-24 shrink-0 rounded-full" />
        ))}
      </div>
    </div>
  );
}

export function ProfileHubSkeleton() {
  return (
    <div className="flex flex-col gap-4 pb-2 pt-1" aria-hidden>
      <div className="flex flex-col items-center gap-3 px-5">
        <SkeletonCircle className="h-24 w-24" />
        <div className="flex w-full flex-col items-center gap-2">
          <SkeletonLine className="h-7 w-48" />
          <SkeletonLine className="h-5 w-32" />
          <SkeletonBlock className="mt-1 h-12 w-full max-w-xs rounded-2xl" />
        </div>
      </div>
      <div className="mx-auto flex max-w-xs flex-row flex-wrap justify-center gap-2">
        <SkeletonBlock className="h-8 w-20 rounded-full" />
        <SkeletonBlock className="h-8 w-24 rounded-full" />
        <SkeletonBlock className="h-8 w-16 rounded-full" />
      </div>
      <div className="-mx-5 flex flex-row gap-3 overflow-hidden px-5">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonBlock key={index} className="size-32 shrink-0 rounded-2xl" />
        ))}
      </div>
      <div className="-mx-5 flex flex-row justify-between px-6 py-3">
        <SkeletonLine className="h-4 w-16" />
        <SkeletonLine className="h-4 w-16" />
        <SkeletonLine className="h-4 w-16" />
      </div>
      <div className="px-5">
        <ActivityCardListSkeleton count={3} />
      </div>
    </div>
  );
}

export function CrownSummarySkeletonBlock() {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div className="flex flex-row items-center gap-2">
        <SkeletonBlock className="h-1.5 rounded-full" style={{ width: 168 }} />
        <SkeletonCircle className="h-9 w-9 shrink-0" />
      </div>
      <SkeletonLine className="w-40" />
    </div>
  );
}

export type ActivityTabCardSkeletonVariant = 'request' | 'response' | 'project' | 'gist';

export function ActivityCardListSkeleton({
  count = 4,
  className,
  variant = 'request',
}: {
  count?: number;
  className?: string;
  variant?: ActivityTabCardSkeletonVariant;
}) {
  return (
    <div className={cn('flex w-full flex-col gap-3', className)}>
      {Array.from({ length: count }, (_, index) => (
        <ActivityTabCardSkeleton key={index} variant={variant} />
      ))}
    </div>
  );
}

function ActivityTabCardSkeleton({ variant }: { variant: ActivityTabCardSkeletonVariant }) {
  const shell = cn(
    'shadow-card flex w-full flex-col rounded-2xl border border-hairline bg-elevated p-4',
  );

  if (variant === 'request') {
    return (
      <div className={cn(shell, 'gap-4')}>
        <div className="flex flex-row items-start justify-between gap-3">
          <SkeletonLine tone="inset" className="h-6 flex-1" />
          <SkeletonBlock tone="inset" className="h-6 w-16 shrink-0 rounded-full" />
        </div>
        <div className="flex flex-row items-end justify-between gap-3">
          <SkeletonLine tone="inset" className="h-4 flex-1" />
          <SkeletonLine tone="inset" className="h-5 w-20 shrink-0" />
        </div>
      </div>
    );
  }

  if (variant === 'project') {
    return (
      <div className={cn(shell, 'gap-3')}>
        <div className="flex flex-row items-start justify-between gap-3">
          <SkeletonLine tone="inset" className="h-6 flex-1" />
          <SkeletonBlock tone="inset" className="h-6 w-16 shrink-0 rounded-full" />
        </div>
        <div className="flex flex-col gap-2">
          <SkeletonLine tone="inset" className="h-4 w-28" />
          <SkeletonBlock tone="inset" className="h-1.5 w-full rounded-full" />
        </div>
        <div className="flex flex-row items-end justify-between gap-3">
          <SkeletonLine tone="inset" className="h-4 flex-1" />
          <SkeletonLine tone="inset" className="h-5 w-20 shrink-0" />
        </div>
      </div>
    );
  }

  if (variant === 'gist') {
    return (
      <div className={cn(shell, 'flex-row gap-3')}>
        <SkeletonBlock tone="inset" className="size-12 shrink-0 rounded-2xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <SkeletonLine tone="inset" className="h-6 w-full" />
          <SkeletonLine tone="inset" className="h-4 w-5/6" />
          <SkeletonLine tone="inset" className="h-4 w-2/3" />
          <SkeletonLine tone="inset" className="h-3 w-16" />
        </div>
      </div>
    );
  }

  return (
    <div className={cn(shell, 'gap-2')}>
      <SkeletonLine tone="inset" className="h-6 w-full" />
      <SkeletonLine tone="inset" className="h-4 w-3/5" />
      <div className="flex flex-row items-end justify-between gap-3 pt-1">
        <SkeletonLine tone="inset" className="h-4 flex-1" />
        <SkeletonBlock tone="inset" className="h-6 w-16 shrink-0 rounded-full" />
      </div>
    </div>
  );
}

export function SearchResultListSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      <SearchDiscoverRowSkeleton variant="request" />
      <SearchDiscoverRowSkeleton variant="person" />
      <SearchDiscoverRowSkeleton variant="project" />
    </div>
  );
}

function SearchDiscoverRowSkeleton({ variant }: { variant: 'request' | 'person' | 'project' }) {
  return (
    <div className="rounded-xl bg-elevated p-3">
      <SkeletonLine tone="inset" className="h-5 w-4/5" />
      {variant === 'person' ? (
        <>
          <SkeletonLine tone="inset" className="mt-2 h-4 w-28" />
          <SkeletonBlock tone="inset" className="mt-2 h-10 w-full rounded-md" />
        </>
      ) : variant === 'project' ? (
        <>
          <SkeletonLine tone="inset" className="mt-2 h-4 w-1/4" />
          <SkeletonLine tone="inset" className="mt-2 w-32" />
        </>
      ) : (
        <>
          <SkeletonLine tone="inset" className="mt-2 h-4 w-1/3" />
          <SkeletonLine tone="inset" className="mt-2 w-24" />
        </>
      )}
    </div>
  );
}

export function ReviewListSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-5" aria-hidden>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-2xl bg-elevated p-4">
          <SkeletonLine tone="inset" className="w-24" />
          <SkeletonLine tone="inset" className="w-full" />
        </div>
      ))}
    </div>
  );
}

export function PublicProfileSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4 px-5 pt-4" aria-hidden>
      <SkeletonCircle className="h-24 w-24" />
      <SkeletonLine className="h-7 w-44" />
      <SkeletonLine className="h-5 w-32" />
      <div className="flex flex-row flex-wrap items-center justify-center gap-2">
        <SkeletonCircle className="h-6 w-6" />
        <SkeletonLine className="w-36" />
        <SkeletonLine className="w-16" />
      </div>
      <div className="flex w-full flex-row gap-4 rounded-2xl bg-elevated">
        <div className="flex flex-1 flex-col items-center gap-2 py-4">
          <SkeletonLine className="h-7 w-10" />
          <SkeletonLine className="h-3 w-16" />
        </div>
        <div className="flex flex-1 flex-col items-center gap-2 py-4">
          <SkeletonLine className="h-7 w-10" />
          <SkeletonLine className="h-3 w-16" />
        </div>
      </div>
      <SkeletonBlock className="h-16 w-full max-w-sm rounded-2xl" />
    </div>
  );
}

export function WalletHomeSkeleton() {
  return (
    <div className="flex flex-col gap-4 px-5 pt-2" aria-hidden>
      <SkeletonBlock className="h-36 w-full rounded-3xl" />
      <div className="flex flex-row gap-3">
        <SkeletonBlock className="h-12 flex-1 rounded-xl" />
        <SkeletonBlock className="h-12 flex-1 rounded-xl" />
      </div>
      <SkeletonLine className="mt-2 h-6 w-32" />
      <ActivityCardListSkeleton count={3} />
    </div>
  );
}

export function ProjectDetailSkeleton() {
  return <RequestDetailSkeleton />;
}

export function RequestDetailSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-5 pt-4" aria-hidden>
      <SkeletonBlock className="h-56 w-full rounded-2xl" />
      <SkeletonLine className="h-7 w-3/4" />
      <SkeletonLine className="w-full" />
      <SkeletonLine className="w-5/6" />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
      <SkeletonLine className="mt-2 h-6 w-32" />
      {Array.from({ length: 4 }, (_, index) => (
        <SkeletonBlock key={index} className="h-24 w-full rounded-2xl" />
      ))}
    </div>
  );
}

export function SettingsMenuSkeleton() {
  return (
    <div className="flex flex-col gap-6 px-5 pt-2" aria-hidden>
      <SkeletonBlock className="h-32 w-full rounded-2xl" />
      <SkeletonBlock className="h-32 w-full rounded-2xl" />
      <SkeletonBlock className="h-24 w-full rounded-2xl" />
    </div>
  );
}

export function FormFieldsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <SkeletonLine className="h-3 w-24" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function ProfileEditFormSkeleton() {
  return (
    <div className="flex flex-col gap-6 px-5 pt-4" aria-hidden>
      <SkeletonCircle className="mx-auto h-24 w-24" />
      <FormFieldsSkeleton rows={4} />
      <ProfileServicesPickerSkeleton />
    </div>
  );
}

export function MessagesInboxSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex flex-row items-center gap-3 rounded-2xl bg-elevated p-4"
        >
          <SkeletonCircle tone="inset" className="h-12 w-12 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <SkeletonLine tone="inset" className="h-4 w-3/5" />
            <SkeletonLine tone="inset" className="h-3 w-4/5" />
          </div>
          <SkeletonLine tone="inset" className="h-3 w-10 shrink-0" />
        </div>
      ))}
    </div>
  );
}

const CONVERSATION_SKELETON_BUBBLES = [
  { align: 'start', className: 'h-16 w-[70%] rounded-2xl rounded-bl-md' },
  { align: 'end', className: 'h-10 w-[55%] rounded-2xl rounded-br-md' },
  { align: 'start', className: 'h-12 w-[60%] rounded-2xl rounded-bl-md' },
  { align: 'end', className: 'h-20 w-[75%] rounded-2xl rounded-br-md' },
] as const;

export function ConversationMessagesSkeleton() {
  return (
    <div className="flex min-h-full flex-1 flex-col justify-end gap-3 px-4 py-3" aria-hidden>
      {Array.from({ length: 10 }, (_, index) => {
        const bubble = CONVERSATION_SKELETON_BUBBLES[index % CONVERSATION_SKELETON_BUBBLES.length];
        if (!bubble) return null;
        return (
          <div key={index} className={bubble.align === 'end' ? 'flex justify-end' : 'flex justify-start'}>
            <SkeletonBlock className={bubble.className} />
          </div>
        );
      })}
    </div>
  );
}

export function ConversationScreenSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-hidden>
      <div className="flex flex-row items-center gap-3 px-4 py-3">
        <SkeletonCircle className="h-10 w-10 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <SkeletonLine className="w-32" />
          <SkeletonLine className="h-3 w-48" />
        </div>
      </div>
      <ConversationMessagesSkeleton />
    </div>
  );
}

export function ListRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex flex-row items-center gap-3 rounded-2xl bg-elevated px-4 py-4"
        >
          <SkeletonCircle className="h-10 w-10 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <SkeletonLine className="w-2/3" />
            <SkeletonLine className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TransactionDetailSkeleton() {
  return (
    <div className="flex flex-col gap-4 px-5 pt-2" aria-hidden>
      <div className="flex flex-col items-center gap-3 py-4">
        <SkeletonCircle className="h-14 w-14" />
        <SkeletonLine className="h-8 w-40" />
        <SkeletonBlock className="h-6 w-28 rounded-full" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="flex flex-row items-center justify-between gap-4 rounded-2xl bg-elevated px-4 py-4"
          >
            <SkeletonLine className="w-24" />
            <SkeletonLine className="w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function RateFormSkeleton() {
  return (
    <div className="flex flex-col gap-6 px-5 pt-4" aria-hidden>
      <div className="flex flex-row justify-center gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonCircle key={index} className="h-10 w-10" />
        ))}
      </div>
      <SkeletonBlock className="h-28 w-full rounded-2xl" />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
    </div>
  );
}

export function PaymentProcessingSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4 px-8 py-12" aria-hidden>
      <SkeletonCircle className="h-20 w-20" />
      <SkeletonLine className="h-6 w-48" />
      <SkeletonLine className="w-full max-w-sm" />
      <SkeletonLine className="w-5/6 max-w-sm" />
    </div>
  );
}

export function WizardScreenSkeleton() {
  return (
    <div className="flex flex-col gap-6 px-5 pt-4" aria-hidden>
      <SkeletonBlock className="h-56 w-full rounded-2xl" />
      <FormFieldsSkeleton rows={3} />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
    </div>
  );
}

export function AnalyticsPageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden>
      <div className="flex shrink-0 flex-col gap-2">
        <SkeletonLine className="h-5 w-16" />
        <div className="flex flex-row items-center gap-2 overflow-hidden">
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonBlock key={index} className="h-9 w-20 shrink-0 rounded-full" />
          ))}
        </div>
      </div>
      <SkeletonBlock className="h-40 w-full rounded-3xl" />
      <SkeletonBlock className="h-36 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonBlock key={index} className="h-20 rounded-2xl" />
        ))}
      </div>
      <CrownSummarySkeletonBlock />
      <ActivityCardListSkeleton count={3} />
    </div>
  );
}