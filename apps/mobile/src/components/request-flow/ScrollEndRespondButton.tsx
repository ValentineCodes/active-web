import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  Text,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { useColors } from '@/theme';

const NEAR_END_PX = 160;

const ENTER_SPRING = {
  damping: 13,
  stiffness: 180,
  mass: 0.7,
  overshootClamping: false,
};

export function useNearScrollEnd(resetKey?: string | number) {
  const [nearEnd, setNearEnd] = useState(false);
  const metrics = useRef({ offset: 0, content: 0, viewport: 0 });
  const [trackedKey, setTrackedKey] = useState(resetKey);
  if (trackedKey !== resetKey) {
    setTrackedKey(resetKey);
    metrics.current.offset = 0;
    setNearEnd(false);
  }

  const publish = useCallback(() => {
    const { offset, content, viewport } = metrics.current;
    if (viewport <= 0) return;
    setNearEnd(content - offset - viewport <= NEAR_END_PX);
  }, []);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      metrics.current.offset = contentOffset.y;
      metrics.current.content = contentSize.height;
      metrics.current.viewport = layoutMeasurement.height;
      publish();
    },
    [publish],
  );

  const onContentSizeChange = useCallback(
    (_width: number, height: number) => {
      metrics.current.content = height;
      publish();
    },
    [publish],
  );

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      metrics.current.viewport = event.nativeEvent.layout.height;
      publish();
    },
    [publish],
  );

  return { nearEnd, onScroll, onContentSizeChange, onLayout };
}

export function ScrollEndRespondButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(0);
  const translateY = useSharedValue(32);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) {
        scale.value = 1;
        translateY.value = 0;
        return;
      }
      scale.value = withSpring(1, ENTER_SPRING);
      translateY.value = withSpring(0, ENTER_SPRING);
    });
    return () => {
      cancelled = true;
    };
  }, [scale, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: Math.max(20, insets.bottom + 12),
          zIndex: 30,
          alignItems: 'center',
          transformOrigin: 'bottom',
        },
        animatedStyle,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          void Haptics.selectionAsync();
          onPress();
        }}
        className="rounded-full bg-active px-8 py-3.5 active:opacity-90"
        style={{
          shadowColor: colors.active,
          shadowOpacity: 0.4,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        }}
      >
        <Text className="text-lg font-semibold text-on-brand">{label}</Text>
      </Pressable>
    </Animated.View>
  );
}
