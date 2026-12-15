import type { IonIconName } from '@/components/ui/ion-icons';

export type OverflowMenuAction = {
  label: string;
  icon: IonIconName;
  onPress: () => void;
  destructive?: boolean;
};

export const overflowMenuIcons = {
  share: 'share-outline',
  reportPost: 'flag-outline',
  reportIssue: 'flag-outline',
  block: 'ban-outline',
  edit: 'create-outline',
  cancel: 'close-circle-outline',
  delete: 'trash-outline',
  pin: 'pin-outline',
} as const satisfies Record<string, IonIconName>;