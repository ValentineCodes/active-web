'use client';

import { Drawer } from 'vaul';

import { VaulSheet } from '@/components/ui/VaulSheet';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  open: boolean;
  onClose: () => void;
  onAllowLocation: () => void;
  loading: boolean;
  permissionDeniedHint: boolean;
};

/** Prompts for location before applying home feed “Nearest” sort. */
export function HomeFeedNearestLocationSheet({
  open,
  onClose,
  onAllowLocation,
  loading,
  permissionDeniedHint,
}: Props) {
  const colors = useColors();

  return (
    <VaulSheet
      open={open}
      onClose={onClose}
      elevated
      dismissible={!loading}
      contentClassName="pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-col gap-5">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-active-soft">
          <IonIcon icon={ionIcons['location-outline']} size={28} color={colors.active} />
        </span>

        <div className="flex flex-col gap-2">
          <Drawer.Title className="text-2xl font-bold leading-8 text-ink">Location needed</Drawer.Title>
          <Drawer.Description className="text-base leading-6 text-muted">
            Allow location to sort your home feed by nearest open requests. We only use it to show
            distance and order results nearby you.
          </Drawer.Description>
        </div>

        {permissionDeniedHint && !loading ? (
          <div className="flex flex-row items-start gap-2.5 rounded-xl bg-surface px-3 py-2.5">
            <IonIcon
              icon={ionIcons['settings-outline']}
              size={18}
              color={colors.muted}
              className="mt-0.5 shrink-0"
            />
            <p className="flex-1 text-sm leading-5 text-muted">
              Turn on location in your browser settings, then try again.
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-3">
          <Button
            label={loading ? 'Getting location…' : 'Allow location'}
            variant="active"
            size="lg"
            loading={loading}
            icon="navigate-outline"
            onClick={onAllowLocation}
          />
          <Button label="Not now" variant="ghost" onClick={onClose} disabled={loading} />
        </div>
      </div>
    </VaulSheet>
  );
}