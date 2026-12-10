import { Share } from 'react-native';

import { env } from '@/lib/env';

export type PostShareEntity = 'request' | 'project';

export function postSharePath(entity: PostShareEntity, entityId: string): string {
  return entity === 'request' ? `/request/${entityId}` : `/project/${entityId}`;
}

export function postShareUrl(entity: PostShareEntity, entityId: string): string {
  const origin = env.webAppOrigin.replace(/\/$/, '');
  return `${origin}${postSharePath(entity, entityId)}`;
}

export async function sharePostListing(options: {
  entity: PostShareEntity;
  entityId: string;
  title: string;
}): Promise<void> {
  const url = postShareUrl(options.entity, options.entityId);
  await Share.share({
    message: `${options.title}\n${url}`,
    url,
    title: options.title,
  });
}