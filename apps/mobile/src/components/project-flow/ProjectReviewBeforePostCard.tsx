import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';

import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { MARKET } from '@/config';
import { formatMoney } from '@/lib/format';

type ProjectReviewBeforePostCardProps = {
  title: string;
  description: string;
  budgetMajor: number;
  minTargetMajor: number;
  minContributionMajor: number;
  deadlineLabel: string;
  visibilityLabel: string;
  locationLabel: string;
  tagSlugs: string[];
  previewUri?: string | null;
  videoPreviewUri?: string | null;
  reviewHeading?: string;
};

function ReviewVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });

  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="cover"
      style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: '#000' }}
    />
  );
}

export function ProjectReviewBeforePostCard({
  title,
  description,
  budgetMajor,
  minTargetMajor,
  minContributionMajor,
  deadlineLabel,
  visibilityLabel,
  locationLabel,
  tagSlugs,
  previewUri,
  videoPreviewUri,
  reviewHeading = 'Review before creating',
}: ProjectReviewBeforePostCardProps) {
  const budgetLabel = formatMoney(budgetMajor, MARKET.currency);
  const minTargetLabel = formatMoney(minTargetMajor, MARKET.currency);
  const minContributionLabel = formatMoney(minContributionMajor, MARKET.currency);

  return (
    <View className="gap-3 rounded-2xl border border-hairline bg-elevated p-4">
      <Text className="text-xs font-semibold uppercase tracking-wide text-subtle">
        {reviewHeading}
      </Text>
      {previewUri ? (
        <Image
          source={{ uri: previewUri }}
          accessibilityLabel="Project photo"
          contentFit="cover"
          className="w-full overflow-hidden rounded-xl bg-surface"
          style={{ aspectRatio: 4 / 3 }}
        />
      ) : null}
      {videoPreviewUri ? <ReviewVideoPreview uri={videoPreviewUri} /> : null}
      <Text className="text-xl font-bold text-ink" numberOfLines={1}>
        {title}
      </Text>
      {description ? (
        <Text className="text-sm leading-5 text-muted" numberOfLines={2}>
          {description}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1 pt-1">
        <Text className="text-base font-bold text-active">{budgetLabel}</Text>
        <Text className="text-sm text-muted">·</Text>
        <Text className="text-sm text-muted">Min. target {minTargetLabel}</Text>
        <Text className="text-sm text-muted">·</Text>
        <Text className="text-sm text-muted">Min. contribution {minContributionLabel}</Text>
        <Text className="text-sm text-muted">·</Text>
        <Text className="text-sm text-muted">{deadlineLabel}</Text>
        <Text className="text-sm text-muted">·</Text>
        <Text className="text-sm text-muted">{visibilityLabel}</Text>
        <Text className="text-sm text-muted">·</Text>
        <Text className="text-sm text-muted">{locationLabel}</Text>
      </View>
      <RequestTagsLine slugs={tagSlugs} />
    </View>
  );
}