import type { IonIconName } from '@/components/ui/ion-icons';
import type { OcticonName } from '@/components/ui/OcticonIcon';

type OverflowMenuActionBase = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** Renders icon only; `label` is used for `aria-label`. */
  iconOnly?: boolean;
};

export type OverflowMenuAction = OverflowMenuActionBase &
  ({ icon: IonIconName; octicon?: never } | { octicon: OcticonName; icon?: never });

export const overflowMenuIcons = {
  share: 'share-outline',
  reportPost: 'flag-outline',
  reportIssue: 'flag-outline',
  block: 'ban-outline',
  edit: 'create-outline',
  cancel: 'close-circle-outline',
  delete: 'trash-outline',
} as const satisfies Record<string, IonIconName>;