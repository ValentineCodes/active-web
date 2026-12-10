import { signOut } from '@/features/auth/api';
import { savePendingAction } from '@/features/auth/pending-action';
import { clearPendingDepositContext, readStoredDepositAmountMajor } from '@/features/wallet/deposit-api';
import { walletDepositFlowParams } from '@/features/wallet/top-up';
import { validateInternalPath } from '@/lib/validate-internal-path';

export const WALLET_RETURN_TO_PARAM = 'returnTo';

export function readWalletReturnTo(param: string | string[] | undefined): string | undefined {
  const value = Array.isArray(param) ? param[0] : param;
  return validateInternalPath(value) ?? undefined;
}

export function buildWalletDepositReviewPath(amountMajor: number, returnTo?: string): string {
  const params = new URLSearchParams({
    amount: String(amountMajor),
    ...walletDepositFlowParams({ returnTo }),
  });
  return `/wallet/deposit/review?${params.toString()}`;
}

/** Path to resume add-money after sign-in (review when amount known, else amount entry). */
export function walletDepositSignInResumePath(options: {
  amountMajor?: number | null;
  returnTo?: string;
}): string {
  const amount =
    options.amountMajor != null && options.amountMajor > 0
      ? options.amountMajor
      : readStoredDepositAmountMajor();
  if (amount != null && amount > 0) {
    return buildWalletDepositReviewPath(amount, options.returnTo);
  }
  const params = new URLSearchParams(walletDepositFlowParams({ returnTo: options.returnTo }));
  const qs = params.toString();
  return qs ? `/wallet/add?${qs}` : '/wallet/add';
}

type DepositFlowRouter = {
  push: (href: string) => void;
};

/** Same pattern as contextual auth: persist intent, sign out stale session, open `/sign-in`. */
export async function signInAndResumeWalletDeposit(
  router: DepositFlowRouter,
  resumePath: string,
): Promise<void> {
  const path = validateInternalPath(resumePath);
  if (!path || !savePendingAction({ type: 'navigate', path })) {
    return;
  }
  await signOut();
  router.push('/sign-in');
}

export function clearWalletDepositNavigationState(): void {
  clearPendingDepositContext();
}

type DepositExitRouter = {
  replace: (href: string) => void;
};

/** Lands on wallet home without leaving add/review/checkout in the history stack. */
export function exitWalletDepositToHome(router: DepositExitRouter): void {
  clearWalletDepositNavigationState();
  router.replace('/wallet');
}

/** Back out of deposit mid-flow; returns to `returnTo` when set, otherwise wallet home. */
export function exitWalletDepositLeaving(router: DepositExitRouter, returnTo?: string): void {
  if (returnTo) {
    clearWalletDepositNavigationState();
    router.replace(returnTo);
    return;
  }
  exitWalletDepositToHome(router);
}

/** Leaves the deposit flow after success (same as leaving, without stacking deposit screens). */
export function exitWalletDepositAfterSuccess(router: DepositExitRouter, returnTo?: string): void {
  exitWalletDepositLeaving(router, returnTo);
}