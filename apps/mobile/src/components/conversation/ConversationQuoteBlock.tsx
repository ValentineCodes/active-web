import { Pressable, Text, View } from 'react-native';

import { cn } from '@/lib/cn';

export function ConversationQuoteBlock({
  authorName,
  excerpt,
  onPress,
}: {
  authorName?: string | null;
  excerpt: string;
  onPress?: () => void;
}) {
  const inner = (
    <View className="border-l-2 border-brand pl-2">
      {authorName ? (
        <Text className="text-xs font-semibold text-brand" numberOfLines={1}>
          {authorName}
        </Text>
      ) : null}
      <Text className={cn('text-xs leading-snug text-muted', authorName ? 'mt-0.5' : undefined)} numberOfLines={2}>
        {excerpt}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} className="mb-1 w-full">
        {inner}
      </Pressable>
    );
  }

  return <View className="mb-1 w-full">{inner}</View>;
}