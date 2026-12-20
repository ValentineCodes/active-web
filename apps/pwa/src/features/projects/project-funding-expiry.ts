import {
  localDateIso,
  localTimeIso,
  validateRequestExpiryChoice,
  type RequestExpiryMode,
} from '@/features/requests/request-expiry-core';
import { resolveRequestExpiresAtIso } from '@/features/requests/request-expiry';

export { validateRequestExpiryChoice };

/** Resolve funding deadline for create_project RPC (same rules as request expiry). */
export async function resolveProjectFundingDeadlineRpcInput(input: {
  mode: RequestExpiryMode;
  futureAt: Date;
}): Promise<{
  fundingDeadlineDate: Date;
  fundingDeadlineTime: Date | null;
}> {
  const expiryError = validateRequestExpiryChoice(input.mode, input.futureAt);
  if (expiryError) {
    throw new Error(expiryError);
  }

  await resolveRequestExpiresAtIso(input);

  const fundingDeadlineDate =
    input.mode === 'today'
      ? new Date(`${localDateIso(new Date())}T12:00:00`)
      : new Date(`${localDateIso(input.futureAt)}T12:00:00`);

  const fundingDeadlineTime = input.mode === 'future' ? input.futureAt : null;

  return { fundingDeadlineDate, fundingDeadlineTime };
}