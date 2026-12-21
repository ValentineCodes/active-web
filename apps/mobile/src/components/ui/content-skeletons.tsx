import { View } from 'react-native';

import { SkeletonBlock } from '@/components/ui/Skeleton';

const SERVICE_LIST_HEIGHT = 168;

export function ProfileServicesPickerSkeleton() {
  return (
    <View className="gap-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View className="flex-row flex-wrap gap-2">
        <SkeletonBlock className="h-9 w-24 rounded-full" />
        <SkeletonBlock className="h-9 w-28 rounded-full" />
      </View>
      <SkeletonBlock className="h-14 w-full rounded-2xl" />
      <ServiceChipGridSkeleton />
    </View>
  );
}

function ServiceChipGridSkeleton() {
  return (
    <View style={{ height: SERVICE_LIST_HEIGHT }} className="overflow-hidden">
      <View
        style={{ height: SERVICE_LIST_HEIGHT }}
        className="flex-row flex-wrap content-start gap-2"
      >
        {Array.from({ length: 12 }, (_, index) => (
          <SkeletonBlock key={index} className="h-9 w-24 rounded-full" />
        ))}
      </View>
    </View>
  );
}

export function ProfileHubSkeleton() {
  return (
    <View className="gap-4 pb-2 pt-1" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View className="items-center gap-3 px-5">
        <SkeletonBlock className="h-24 w-24 rounded-full" />
        <View className="w-full items-center gap-2">
          <SkeletonBlock className="h-7 w-48 rounded-lg" />
          <SkeletonBlock className="h-5 w-32 rounded-lg" />
          <SkeletonBlock className="mt-1 h-12 w-full max-w-xs rounded-2xl" />
        </View>
      </View>
      <View className="px-5">
        <CrownSummarySkeletonBlock />
      </View>
      <View className="mx-5 flex-row rounded-3xl border border-hairline bg-elevated px-2 py-4">
        <ProfileStatSkeletonCell />
        <View className="w-px self-stretch bg-hairline" />
        <ProfileStatSkeletonCell />
        <View className="w-px self-stretch bg-hairline" />
        <ProfileStatSkeletonCell />
      </View>
      <View className="mx-auto max-w-xs flex-row flex-wrap justify-center gap-2">
        <SkeletonBlock className="h-8 w-20 rounded-full" />
        <SkeletonBlock className="h-8 w-24 rounded-full" />
        <SkeletonBlock className="h-8 w-16 rounded-full" />
      </View>
      <View className="-mx-5 flex-row gap-3 overflow-hidden px-5">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonBlock key={index} className="h-32 w-32 shrink-0 rounded-2xl" />
        ))}
      </View>
      <View className="-mx-5 flex-row justify-between border-b border-hairline px-6 py-3">
        <SkeletonBlock className="h-4 w-16 rounded-lg" />
        <SkeletonBlock className="h-4 w-16 rounded-lg" />
        <SkeletonBlock className="h-4 w-16 rounded-lg" />
      </View>
      <ActivityCardListSkeleton count={3} />
    </View>
  );
}

function ProfileStatSkeletonCell() {
  return (
    <View className="flex-1 items-center gap-1">
      <SkeletonBlock className="h-6 w-8 rounded-lg" />
      <SkeletonBlock className="h-3 w-16 rounded-lg" />
    </View>
  );
}

export function CrownSummarySkeletonBlock() {
  return (
    <View className="w-full items-center gap-2">
      <View className="flex-row items-center gap-2">
        <SkeletonBlock className="h-1.5 rounded-full" style={{ width: 168 }} />
        <SkeletonBlock className="h-9 w-9 rounded-full" />
      </View>
      <SkeletonBlock className="h-4 w-40 rounded-lg" />
    </View>
  );
}

export function ActivityCardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View className="gap-3 px-5 py-2">
      {Array.from({ length: count }, (_, index) => (
        <ActivityCardSkeleton key={index} />
      ))}
    </View>
  );
}

function ActivityCardSkeleton() {
  return (
    <View className="gap-4 rounded-2xl border border-hairline bg-elevated p-4">
      <View className="flex-row items-start justify-between gap-3">
        <SkeletonBlock className="h-6 flex-1 rounded-lg" />
        <SkeletonBlock className="h-6 w-16 rounded-full" />
      </View>
      <View className="flex-row items-end justify-between gap-3">
        <SkeletonBlock className="h-4 w-2/5 rounded-lg" />
        <SkeletonBlock className="h-5 w-20 rounded-lg" />
      </View>
    </View>
  );
}

export function SearchResultListSkeleton() {
  return (
    <View className="gap-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SearchDiscoverRowSkeleton variant="request" />
      <SearchDiscoverRowSkeleton variant="person" />
      <SearchDiscoverRowSkeleton variant="project" />
    </View>
  );
}

function SearchDiscoverRowSkeleton({ variant }: { variant: 'request' | 'person' | 'project' }) {
  return (
    <View className="rounded-xl bg-surface p-3">
      <SkeletonBlock className="h-5 w-4/5 rounded-lg" />
      {variant === 'person' ? (
        <>
          <SkeletonBlock className="mt-2 h-4 w-28 rounded-lg" />
          <SkeletonBlock className="mt-2 h-10 w-full rounded-lg" />
        </>
      ) : variant === 'project' ? (
        <>
          <SkeletonBlock className="mt-2 h-4 w-1/4 rounded-lg" />
          <SkeletonBlock className="mt-2 h-4 w-32 rounded-lg" />
        </>
      ) : (
        <>
          <SkeletonBlock className="mt-2 h-4 w-1/3 rounded-lg" />
          <SkeletonBlock className="mt-2 h-4 w-24 rounded-lg" />
        </>
      )}
    </View>
  );
}

export function PublicProfileSkeleton() {
  return (
    <View className="items-center gap-4 px-5 pt-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SkeletonBlock className="h-24 w-24 rounded-full" />
      <SkeletonBlock className="h-7 w-44 rounded-lg" />
      <SkeletonBlock className="h-5 w-32 rounded-lg" />
      <View className="flex-row flex-wrap items-center justify-center gap-2">
        <SkeletonBlock className="h-6 w-6 rounded-full" />
        <SkeletonBlock className="h-4 w-36 rounded-lg" />
        <SkeletonBlock className="h-4 w-16 rounded-lg" />
      </View>
      <View className="w-full flex-row rounded-2xl border border-hairline bg-elevated">
        <View className="flex-1 items-center gap-2 py-4">
          <SkeletonBlock className="h-7 w-10 rounded-lg" />
          <SkeletonBlock className="h-3 w-16 rounded-lg" />
        </View>
        <View className="w-px bg-hairline" />
        <View className="flex-1 items-center gap-2 py-4">
          <SkeletonBlock className="h-7 w-10 rounded-lg" />
          <SkeletonBlock className="h-3 w-16 rounded-lg" />
        </View>
      </View>
      <SkeletonBlock className="h-20 w-full rounded-2xl" />
    </View>
  );
}

export function WalletHomeSkeleton() {
  return (
    <View className="gap-4 px-5 pt-2">
      <SkeletonBlock className="h-36 w-full rounded-3xl" />
      <View className="flex-row gap-3">
        <SkeletonBlock className="h-12 flex-1 rounded-xl" />
        <SkeletonBlock className="h-12 flex-1 rounded-xl" />
      </View>
      <SkeletonBlock className="mt-2 h-6 w-32 rounded-lg" />
      <ActivityCardListSkeleton count={3} />
    </View>
  );
}

export function ProjectDetailSkeleton() {
  return <RequestDetailSkeleton />;
}

export function RequestDetailSkeleton() {
  return (
    <View className="min-h-0 flex-1 gap-4 px-5 pt-4">
      <SkeletonBlock className="h-56 w-full rounded-2xl" />
      <SkeletonBlock className="h-7 w-3/4 rounded-lg" />
      <SkeletonBlock className="h-4 w-full rounded-lg" />
      <SkeletonBlock className="h-4 w-5/6 rounded-lg" />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
      <SkeletonBlock className="mt-2 h-6 w-32 rounded-lg" />
      {Array.from({ length: 4 }, (_, index) => (
        <SkeletonBlock key={index} className="h-24 w-full rounded-2xl" />
      ))}
    </View>
  );
}

export function SettingsMenuSkeleton() {
  return (
    <View className="gap-6 px-5 pt-2">
      <SkeletonBlock className="h-32 w-full rounded-2xl" />
      <SkeletonBlock className="h-32 w-full rounded-2xl" />
      <SkeletonBlock className="h-24 w-full rounded-2xl" />
    </View>
  );
}

export function ReviewListSkeleton() {
  return (
    <View className="gap-3 px-5">
      {Array.from({ length: 3 }, (_, index) => (
        <View key={index} className="gap-2 rounded-2xl bg-surface p-4">
          <SkeletonBlock className="h-4 w-24 rounded-lg" />
          <SkeletonBlock className="h-4 w-full rounded-lg" />
        </View>
      ))}
    </View>
  );
}

export function FormFieldsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} className="gap-2">
          <SkeletonBlock className="h-3 w-24 rounded-lg" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
        </View>
      ))}
    </View>
  );
}

export function ProfileEditFormSkeleton() {
  return (
    <View className="gap-6 px-5 pt-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SkeletonBlock className="mx-auto h-24 w-24 rounded-full" />
      <FormFieldsSkeleton rows={4} />
      <ProfileServicesPickerSkeleton />
    </View>
  );
}

export function MessagesInboxSkeleton({ count = 5 }: { count?: number }) {
  return (
    <View className="gap-3" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, index) => (
        <View key={index} className="flex-row items-center gap-3 rounded-2xl border border-hairline bg-elevated p-4">
          <SkeletonBlock className="h-12 w-12 rounded-full" />
          <View className="min-w-0 flex-1 gap-2">
            <SkeletonBlock className="h-4 w-3/5 rounded-lg" />
            <SkeletonBlock className="h-3 w-4/5 rounded-lg" />
          </View>
          <SkeletonBlock className="h-3 w-10 rounded-lg" />
        </View>
      ))}
    </View>
  );
}

const CONVERSATION_SKELETON_BUBBLES = [
  { align: 'start', className: 'h-16 w-[70%] rounded-2xl' },
  { align: 'end', className: 'h-10 w-[55%] rounded-2xl' },
  { align: 'start', className: 'h-12 w-[60%] rounded-2xl' },
  { align: 'end', className: 'h-20 w-[75%] rounded-2xl' },
] as const;

export function ConversationMessagesSkeleton() {
  return (
    <View
      className="min-h-full flex-1 justify-end gap-3 px-4 py-3"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: 10 }, (_, index) => {
        const bubble = CONVERSATION_SKELETON_BUBBLES[index % CONVERSATION_SKELETON_BUBBLES.length];
        if (!bubble) return null;
        return (
          <View key={index} className={bubble.align === 'end' ? 'items-end' : 'items-start'}>
            <SkeletonBlock className={bubble.className} />
          </View>
        );
      })}
    </View>
  );
}

export function ConversationScreenSkeleton() {
  return (
    <View className="min-h-0 flex-1" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View className="flex-row items-center gap-3 border-b border-hairline px-4 py-3">
        <SkeletonBlock className="h-10 w-10 rounded-full" />
        <View className="min-w-0 flex-1 gap-2">
          <SkeletonBlock className="h-4 w-32 rounded-lg" />
          <SkeletonBlock className="h-3 w-48 rounded-lg" />
        </View>
      </View>
      <ConversationMessagesSkeleton />
    </View>
  );
}

export function ListRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View className="overflow-hidden rounded-2xl border border-hairline bg-elevated">
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          className="flex-row items-center gap-3 border-b border-hairline px-4 py-4 last:border-b-0"
        >
          <SkeletonBlock className="h-10 w-10 rounded-full" />
          <View className="min-w-0 flex-1 gap-2">
            <SkeletonBlock className="h-4 w-2/3 rounded-lg" />
            <SkeletonBlock className="h-3 w-1/2 rounded-lg" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function TransactionDetailSkeleton() {
  return (
    <View className="gap-4 px-5 pt-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View className="items-center gap-3 py-4">
        <SkeletonBlock className="h-14 w-14 rounded-full" />
        <SkeletonBlock className="h-8 w-40 rounded-lg" />
        <SkeletonBlock className="h-6 w-28 rounded-full" />
      </View>
      <View className="overflow-hidden rounded-2xl border border-hairline bg-elevated">
        {Array.from({ length: 4 }, (_, index) => (
          <View
            key={index}
            className="flex-row items-center justify-between gap-4 border-b border-hairline px-4 py-4 last:border-b-0"
          >
            <SkeletonBlock className="h-4 w-24 rounded-lg" />
            <SkeletonBlock className="h-4 w-32 rounded-lg" />
          </View>
        ))}
      </View>
    </View>
  );
}

export function RateFormSkeleton() {
  return (
    <View className="gap-6 px-5 pt-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View className="flex-row justify-center gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonBlock key={index} className="h-10 w-10 rounded-full" />
        ))}
      </View>
      <SkeletonBlock className="h-28 w-full rounded-2xl" />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
    </View>
  );
}

export function PaymentProcessingSkeleton() {
  return (
    <View
      className="items-center gap-4 px-8 py-12"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SkeletonBlock className="h-20 w-20 rounded-full" />
      <SkeletonBlock className="h-6 w-48 rounded-lg" />
      <SkeletonBlock className="h-4 w-full max-w-sm rounded-lg" />
      <SkeletonBlock className="h-4 w-5/6 max-w-sm rounded-lg" />
    </View>
  );
}

export function WizardScreenSkeleton() {
  return (
    <View className="gap-6 px-5 pt-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SkeletonBlock className="h-56 w-full rounded-2xl" />
      <FormFieldsSkeleton rows={3} />
      <SkeletonBlock className="h-12 w-full rounded-xl" />
    </View>
  );
}