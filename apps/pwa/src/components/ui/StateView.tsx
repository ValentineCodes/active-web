'use client';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { cn } from '@/lib/cn';
import { useRouter } from '@/lib/navigation';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { isInvalidOrExpiredSessionMessage, toUserMessage } from '@/lib/supabase/errors';
import { useColors } from '@/theme/ThemeProvider';

export function LoadingState({ label }: { label?: string }) {
  const colors = useColors();
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-3 p-8"
      role="status"
      aria-busy
    >
      <SpinnerRing color={colors.brand} />
      {label ? <p className="text-sm text-muted">{label}</p> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  description,
  action,
  layout = 'screen',
  messageClassName,
}: {
  icon?: IonIconName;
  title: string;
  message?: string;
  description?: string;
  action?: { label: string; onPress: () => void };
  layout?: 'screen' | 'list';
  messageClassName?: string;
}) {
  const colors = useColors();
  const body = message ?? description ?? '';
  return (
    <div
      className={cn(
        'w-full items-center gap-3 text-center',
        layout === 'list' ? 'flex flex-col px-2 py-8' : 'flex flex-1 flex-col justify-center p-8',
      )}
    >
      {icon ? (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft">
          <IonIcon icon={ionIcons[icon]} size={28} color={colors.brand} />
        </div>
      ) : null}
      <p
        className={cn(
          'font-semibold text-ink',
          layout === 'list' ? 'text-center text-lg' : 'text-base',
        )}
      >
        {title}
      </p>
      {body ? (
        <p
          className={cn(
            'max-w-xs text-muted',
            messageClassName ?? (layout === 'list' ? 'text-center text-base' : 'text-sm'),
          )}
        >
          {body}
        </p>
      ) : null}
      {action ? (
        <div className="mt-2 w-full max-w-sm">
          <Button label={action.label} onClick={action.onPress} variant="primary" />
        </div>
      ) : null}
    </div>
  );
}

export function SuccessBanner({ message }: { message: string }) {
  const colors = useColors();
  return (
    <div className="flex flex-row items-start gap-2 rounded-xl bg-active-soft p-3" role="status">
      <IonIcon icon={ionIcons['checkmark-circle']} size={18} color={colors.active} />
      <p className="flex-1 text-sm text-ink">{message}</p>
    </div>
  );
}

export function InlineError({
  error,
  message,
  onRetry,
  hideSignInButton = false,
}: {
  error?: unknown;
  message?: string;
  onRetry?: () => void;
  /** When the page renders its own full-width sign-in CTA (e.g. deposit review). */
  hideSignInButton?: boolean;
}) {
  const colors = useColors();
  const router = useRouter();
  const text = error !== undefined ? toUserMessage(error) : (message ?? 'Something went wrong.');
  const showSignIn = isInvalidOrExpiredSessionMessage(text);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-row items-start gap-2 rounded-xl bg-danger-soft p-3" role="alert">
        <IonIcon icon={ionIcons['alert-circle']} size={18} color={colors.danger} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm text-danger">{text}</p>
          {showSignIn && !hideSignInButton ? (
            <Button
              label="Sign in"
              variant="active"
              size="md"
              corner="2xl"
              className="w-full"
              onClick={() => router.push('/sign-in')}
            />
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <button type="button" className="text-sm font-semibold text-brand" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

function SpinnerRing({ color }: { color: string }) {
  return (
    <div
      className="h-8 w-8 animate-spin rounded-full"
      style={{
        borderWidth: 2,
        borderStyle: 'solid',
        borderLeftColor: color,
        borderRightColor: color,
        borderBottomColor: color,
        borderTopColor: 'transparent',
      }}
      aria-hidden
    />
  );
}
