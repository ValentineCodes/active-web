import { SkeletonBlock } from '@/components/ui/Skeleton';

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
        <SkeletonBlock className="h-24 w-24 rounded-full" />
        <div className="flex w-full flex-col items-center gap-2">
          <SkeletonBlock className="h-7 w-48 rounded-md" />
          <SkeletonBlock className="h-5 w-32 rounded-md" />
          <SkeletonBlock className="mt-1 h-12 w-full max-w-xs rounded-2xl" />
        </div>
      </div>
      <div className="px-5">
        <CrownSummarySkeletonBlock />
      </div>
      <div className="mx-5 flex w-auto flex-row rounded-3xl border border-hairline bg-elevated px-2 py-4">
        <ProfileStatSkeletonCell />
        <div className="w-px self-stretch bg-hairline" aria-hidden />
        <ProfileStatSkeletonCell />
        <div className="w-px self-stretch bg-hairline" aria-hidden />
        <ProfileStatSkeletonCell />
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
      <div className="-mx-5 flex flex-row justify-between border-b border-hairline px-6 py-3">
        <SkeletonBlock className="h-4 w-16 rounded-md" />
        <SkeletonBlock className="h-4 w-16 rounded-md" />
        <SkeletonBlock className="h-4 w-16 rounded-md" />
      </div>
      <ActivityCardListSkeleton count={3} />
    </div>
  );
}

function ProfileStatSkeletonCell() {
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <SkeletonBlock className="h-6 w-8 rounded-md" />
      <SkeletonBlock className="h-3 w-16 rounded-md" />
    </div>
  );
}

export function CrownSummarySkeletonBlock() {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div className="flex flex-row items-center gap-2">
        <SkeletonBlock className="h-1.5 rounded-full" style={{ width: 168 }} />
        <SkeletonBlock className="h-9 w-9 shrink-0 rounded-full" />
      </div>
      <SkeletonBlock className="h-4 w-40 rounded-md" />
    </div>
  );
}

export function ActivityCardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-3 px-5 py-2">
      {Array.from({ length: count }, (_, index) => (
        <ActivityCardSkeleton key={index} />
      ))}
    </div>
  );
}

function ActivityCardSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-elevated p-4 shadow-card">
      <div className="flex flex-row items-start justify-between gap-3">
        <SkeletonBlock className="h-6 flex-1 rounded-md" />
        <SkeletonBlock className="h-6 w-16 shrink-0 rounded-full" />
      </div>
      <div className="flex flex-row items-end justify-between gap-3">
        <SkeletonBlock className="h-4 w-2/5 rounded-md" />
        <SkeletonBlock className="h-5 w-20 shrink-0 rounded-md" />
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
    <div className="rounded-xl bg-surface p-3">
      <SkeletonBlock className="h-5 w-4/5 rounded-md" />
      {variant === 'person' ? (
        <>
          <SkeletonBlock className="mt-2 h-4 w-28 rounded-md" />
          <SkeletonBlock className="mt-2 h-10 w-full rounded-md" />
        </>
      ) : variant === 'project' ? (
        <>
          <SkeletonBlock className="mt-2 h-4 w-1/4 rounded-md" />
          <SkeletonBlock className="mt-2 h-4 w-32 rounded-md" />
        </>
      ) : (
        <>
          <SkeletonBlock className="mt-2 h-4 w-1/3 rounded-md" />
          <SkeletonBlock className="mt-2 h-4 w-24 rounded-md" />
        </>
      )}
    </div>
  );
}

export function ReviewListSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-5" aria-hidden>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
          <SkeletonBlock className="h-4 w-24 rounded-md" />
          <SkeletonBlock className="h-4 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function PublicProfileSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4 px-5 pt-4" aria-hidden>
      <SkeletonBlock className="h-24 w-24 rounded-full" />
      <SkeletonBlock className="h-7 w-44 rounded-md" />
      <SkeletonBlock className="h-5 w-32 rounded-md" />
      <div className="flex flex-row flex-wrap items-center justify-center gap-2">
        <SkeletonBlock className="h-6 w-6 rounded-full" />
        <SkeletonBlock className="h-4 w-36 rounded-md" />
        <SkeletonBlock className="h-4 w-16 rounded-md" />
      </div>
      <div className="flex w-full rounded-2xl border border-hairline bg-elevated">
        <div className="flex flex-1 flex-col items-center gap-2 py-4">
          <SkeletonBlock className="h-7 w-10 rounded-md" />
          <SkeletonBlock className="h-3 w-16 rounded-md" />
        </div>
        <div className="w-px bg-hairline" aria-hidden />
        <div className="flex flex-1 flex-col items-center gap-2 py-4">
          <SkeletonBlock className="h-7 w-10 rounded-md" />
          <SkeletonBlock className="h-3 w-16 rounded-md" />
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
      <SkeletonBlock className="mt-2 h-6 w-32 rounded-md" />
      <ActivityCardListSkeleton count={3} />
    </div>
  );
}

export function ProjectDetailSkeleton() {
  return <RequestDetailSkeleton />;
}

export function RequestDetailSkeleton() {
  return (
    <div className="flex flex-col gap-4 px-5 pt-4" aria-hidden>
      <SkeletonBlock className="h-56 w-full rounded-2xl" />
      <SkeletonBlock className="h-7 w-3/4 rounded-md" />
      <SkeletonBlock className="h-4 w-full rounded-md" />
      <SkeletonBlock className="h-4 w-5/6 rounded-md" />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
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
          <SkeletonBlock className="h-3 w-24 rounded-md" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function ProfileEditFormSkeleton() {
  return (
    <div className="flex flex-col gap-6 px-5 pt-4" aria-hidden>
      <SkeletonBlock className="mx-auto h-24 w-24 rounded-full" />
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
          className="flex flex-row items-center gap-3 rounded-2xl border border-hairline bg-elevated p-4"
        >
          <SkeletonBlock className="h-12 w-12 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <SkeletonBlock className="h-4 w-3/5 rounded-md" />
            <SkeletonBlock className="h-3 w-4/5 rounded-md" />
          </div>
          <SkeletonBlock className="h-3 w-10 shrink-0 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function ConversationMessagesSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 pt-3" aria-hidden>
      <div className="flex justify-start">
        <SkeletonBlock className="h-16 w-[70%] rounded-2xl rounded-bl-md" />
      </div>
      <div className="flex justify-end">
        <SkeletonBlock className="h-10 w-[55%] rounded-2xl rounded-br-md" />
      </div>
      <div className="flex justify-start">
        <SkeletonBlock className="h-12 w-[60%] rounded-2xl rounded-bl-md" />
      </div>
      <div className="flex justify-end">
        <SkeletonBlock className="h-20 w-[75%] rounded-2xl rounded-br-md" />
      </div>
    </div>
  );
}

export function ConversationScreenSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-hidden>
      <div className="flex flex-row items-center gap-3 border-b border-hairline px-4 py-3">
        <SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <SkeletonBlock className="h-4 w-32 rounded-md" />
          <SkeletonBlock className="h-3 w-48 rounded-md" />
        </div>
      </div>
      <ConversationMessagesSkeleton />
    </div>
  );
}

export function ListRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      className="overflow-hidden rounded-2xl border border-hairline bg-elevated"
      aria-hidden
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex flex-row items-center gap-3 border-b border-hairline px-4 py-4 last:border-b-0"
        >
          <SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <SkeletonBlock className="h-4 w-2/3 rounded-md" />
            <SkeletonBlock className="h-3 w-1/2 rounded-md" />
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
        <SkeletonBlock className="h-14 w-14 rounded-full" />
        <SkeletonBlock className="h-8 w-40 rounded-md" />
        <SkeletonBlock className="h-6 w-28 rounded-full" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-hairline bg-elevated">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="flex flex-row items-center justify-between gap-4 border-b border-hairline px-4 py-4 last:border-b-0"
          >
            <SkeletonBlock className="h-4 w-24 rounded-md" />
            <SkeletonBlock className="h-4 w-32 rounded-md" />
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
          <SkeletonBlock key={index} className="h-10 w-10 rounded-full" />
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
      <SkeletonBlock className="h-20 w-20 rounded-full" />
      <SkeletonBlock className="h-6 w-48 rounded-md" />
      <SkeletonBlock className="h-4 w-full max-w-sm rounded-md" />
      <SkeletonBlock className="h-4 w-5/6 max-w-sm rounded-md" />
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