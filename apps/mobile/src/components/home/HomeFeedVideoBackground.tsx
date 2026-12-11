import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';

type Props = {
  videoPath: string;
  posterPath?: string | null;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
};

function ActiveVideoLayer({
  uri,
  isActive,
  muted,
  onToggleMute,
}: {
  uri: string;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = muted;
  });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (isActive) {
      player.play();
    } else {
      player.pause();
      player.currentTime = 0;
    }
  }, [isActive, player]);

  return (
    <>
      <VideoView
        player={player}
        contentFit="cover"
        nativeControls={false}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Unmute video' : 'Mute video'}
        onPress={(event) => {
          event.stopPropagation();
          onToggleMute();
        }}
        className="absolute right-16 top-4 z-[4] rounded-full bg-black/45 px-2.5 py-1 active:opacity-90"
      >
        <Text className="text-xs font-semibold text-white">{muted ? 'Unmute' : 'Mute'}</Text>
      </Pressable>
    </>
  );
}

export function HomeFeedVideoBackground({
  videoPath,
  isActive,
  muted,
  onToggleMute,
}: Props) {
  const videoUrl = useRequestAttachmentUrl(videoPath);
  const uri = videoUrl.data;

  if (!uri) {
    return <View className="absolute inset-0 bg-black" />;
  }

  return (
    <ActiveVideoLayer uri={uri} isActive={isActive} muted={muted} onToggleMute={onToggleMute} />
  );
}