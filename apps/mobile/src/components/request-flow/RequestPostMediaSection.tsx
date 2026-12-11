import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import { RequestAttachmentSection } from '@/components/request-flow/RequestAttachmentSection';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';

type Props = {
  attachmentPath?: string | null;
  videoPath?: string | null;
};

function InlineVideo({ uri }: { uri: string }) {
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
      style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: '#000' }}
    />
  );
}

export function RequestPostMediaSection({ attachmentPath, videoPath }: Props) {
  const videoUrl = useRequestAttachmentUrl(videoPath);
  const [showPlayer, setShowPlayer] = useState(false);

  return (
    <View className="gap-3">
      <RequestAttachmentSection attachmentPath={attachmentPath} />
      {videoPath ? (
        videoUrl.data && showPlayer ? (
          <InlineVideo uri={videoUrl.data} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play request video"
            disabled={!videoUrl.data}
            onPress={() => setShowPlayer(true)}
            className="aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl bg-black active:opacity-95"
          >
            <Text className="text-sm font-semibold text-white">
              {videoUrl.isPending ? 'Loading video…' : 'Tap to play video'}
            </Text>
          </Pressable>
        )
      ) : null}
    </View>
  );
}