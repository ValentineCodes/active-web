const MAX_AGE_MS = 30 * 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export type PendingFollowUp =
  | {
      kind: 'wallet_accept_response';
      requestId: string;
      responseId: string;
      savedAt: number;
    }
  | {
      kind: 'wallet_project_contribute';
      projectId: string;
      amountMajor: number;
      savedAt: number;
    };

export type PendingFollowUpInput =
  | { kind: 'wallet_accept_response'; requestId: string; responseId: string }
  | { kind: 'wallet_project_contribute'; projectId: string; amountMajor: number };

let pendingFollowUp: PendingFollowUp | null = null;

function validateFollowUp(raw: PendingFollowUp): PendingFollowUp | null {
  if (Date.now() - raw.savedAt > MAX_AGE_MS) return null;
  if (raw.kind === 'wallet_accept_response') {
    if (!isUuid(raw.requestId) || !isUuid(raw.responseId)) return null;
    return raw;
  }
  if (raw.kind === 'wallet_project_contribute') {
    if (!isUuid(raw.projectId)) return null;
    if (!Number.isFinite(raw.amountMajor) || raw.amountMajor <= 0) return null;
    return raw;
  }
  return null;
}

export function readPendingFollowUp(): PendingFollowUp | null {
  if (!pendingFollowUp) return null;
  const valid = validateFollowUp(pendingFollowUp);
  if (!valid) {
    pendingFollowUp = null;
    return null;
  }
  return valid;
}

export function savePendingFollowUp(input: PendingFollowUpInput): boolean {
  const next = { ...input, savedAt: Date.now() } as PendingFollowUp;
  const valid = validateFollowUp(next);
  if (!valid) return false;
  pendingFollowUp = valid;
  return true;
}

export function clearPendingFollowUp(): void {
  pendingFollowUp = null;
}

export function consumePendingFollowUp(): PendingFollowUp | null {
  const followUp = readPendingFollowUp();
  clearPendingFollowUp();
  return followUp;
}