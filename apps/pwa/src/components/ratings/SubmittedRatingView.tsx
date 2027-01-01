'use client';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { IonIcon } from '@/components/ui/IonIcon';
import { Screen } from '@/components/ui/Screen';
import { StarPicker } from '@/components/ui/Stars';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

/** The rating screen after submitting: same layout, read-only. */
export function SubmittedRatingView({
  title,
  counterpartyName,
  counterpartyAvatarPath,
  stars,
  comment,
  onClose,
}: {
  title: string;
  counterpartyName: string | null | undefined;
  counterpartyAvatarPath: string | null | undefined;
  stars: number;
  comment: string | null;
  onClose: () => void;
}) {
  const colors = useColors();
  const firstName = counterpartyName?.split(' ')[0] ?? 'them';

  return (
    <Screen className="flex min-h-[100dvh] flex-col">
      <Header title="" onClose={onClose} />

      <div className="flex min-h-0 flex-1 flex-col justify-between gap-8 overflow-y-auto p-5 pb-12">
        <div className="flex flex-col items-center gap-4">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft">
            <IonIcon icon={ionIcons['checkmark-circle']} size={32} color={colors.brand} />
          </span>
          <h2 className="text-center text-2xl font-bold text-ink">{title}</h2>
          <p className="text-center text-base text-muted">You’ve already left your rating.</p>

          <Avatar path={counterpartyAvatarPath} name={counterpartyName} size="lg" />
          <p className="text-center text-lg font-semibold text-ink">Your rating for {firstName}</p>
        </div>

        <div className="flex flex-col gap-6">
          <StarPicker value={stars} />
          {comment ? (
            <p className="whitespace-pre-wrap break-words rounded-2xl border border-hairline bg-elevated p-4 text-base text-ink">
              {comment}
            </p>
          ) : null}
        </div>

        <Button label="Done" size="lg" corner="2xl" onClick={onClose} />
      </div>
    </Screen>
  );
}
