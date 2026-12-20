'use client';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

const INSUFFICIENT_WALLET_CAPTION =
  "You don't have enough money in your wallet";

export function InsufficientWalletSheet({
  open,
  onClose,
  onAddMoney,
}: {
  open: boolean;
  onClose: () => void;
  onAddMoney: () => void;
}) {
  const colors = useColors();

  return (
    <VaulSheet open={open} onClose={onClose} elevated>
      <div className="flex flex-col gap-5">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warning-soft">
          <IonIcon icon={ionIcons['wallet-outline']} size={26} color={colors.warning} />
        </span>

        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold leading-8 text-ink">You&apos;re Broke!</h2>
          <p className="text-base leading-6 text-muted">{INSUFFICIENT_WALLET_CAPTION}</p>
        </div>

        <div className="flex flex-row gap-3">
          <Button
            label="Not now"
            variant="secondary"
            size="lg"
            corner="2xl"
            className="min-w-0 flex-1"
            onClick={onClose}
          />
          <Button
            label="Add money"
            variant="active"
            size="lg"
            corner="2xl"
            className="min-w-0 flex-1"
            onClick={onAddMoney}
          />
        </div>
      </div>
    </VaulSheet>
  );
}