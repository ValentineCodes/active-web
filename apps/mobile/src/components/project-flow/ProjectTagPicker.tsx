import { useMemo } from 'react';
import { View } from 'react-native';

import { CategorizedTagPicker } from '@/components/request-flow/CategorizedTagPicker';
import { groupRequestTagsByCategory } from '@/features/requests/tag-catalogue-filter';
import { useTagCatalogue, type RequestTag } from '@/features/requests/tags';
import { ProfileServicesPickerSkeleton } from '@/components/ui/content-skeletons';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

export function ProjectTagPicker({
  selected,
  onChange,
}: {
  selected: RequestTag[];
  onChange: (next: RequestTag[]) => void;
}) {
  const catalogue = useTagCatalogue();
  const sections = useMemo(
    () => groupRequestTagsByCategory(catalogue.data ?? []),
    [catalogue.data],
  );

  if (showQuerySkeleton(catalogue)) {
    return <ProfileServicesPickerSkeleton />;
  }

  return (
    <CategorizedTagPicker
      sections={sections}
      selected={selected}
      maxSelected={100}
      onChange={onChange}
      loading={showQuerySkeleton(catalogue)}
      error={catalogue.isError}
    />
  );
}