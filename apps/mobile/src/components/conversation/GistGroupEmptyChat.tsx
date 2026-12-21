import { Text, View } from 'react-native';

export function GistGroupEmptyChat() {
  return (
    <View className="items-center gap-4 px-8">
      <View className="h-28 w-28 items-center justify-center rounded-full bg-info-soft shadow-lg">
        <Text className="text-6xl leading-none">🥶</Text>
      </View>
      <View className="max-w-xs gap-1">
        <Text className="text-center text-xl font-semibold text-ink">It's cold in here</Text>
        <Text className="text-center text-base text-muted">
          Be the first to say <Text className="font-semibold text-ink">Hi</Text>
        </Text>
      </View>
    </View>
  );
}
