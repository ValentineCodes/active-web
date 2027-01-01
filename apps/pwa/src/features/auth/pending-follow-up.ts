import type { GistViewerReaction } from '@/features/gist/gist-viewer-reaction';

const STORAGE_KEY = 'active:pending-follow-up';
const MAX_AGE_MS = 30 * 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

function isGistReaction(value: unknown): value is GistViewerReaction {
  return value === 'like' || value === 'dislike';
}

export type PendingFollowUp =
  | { kind: 'gist_reaction'; gistId: string; reaction: GistViewerReaction; savedAt: number }
  | {
      kind: 'wallet_accept_response';
      requestId: string;
      responseId: string;
      savedAt: number;
    }
  | {
      kind: 'wallet_project_contribute';
      projectId: string;
      obligationId: string;
      amountMajor: number;
      savedAt: number;
    };

export type PendingFollowUpInput =
  | { kind: 'gist_reaction'; gistId: string; reaction: GistViewerReaction }
  | { kind: 'wallet_accept_response'; requestId: string; responseId: string }
  | { kind: 'wallet_project_contribute'; projectId: string; obligationId: string; amountMajor: number };

export function validatePendingFollowUp(raw: unknown): PendingFollowUp | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const savedAt = record.savedAt;
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null;
  if (Date.now() - savedAt > MAX_AGE_MS) return null;

  const kind = record.kind;
  if (kind === 'gist_reaction') {
    const gistId = typeof record.gistId === 'string' ? record.gistId.trim() : '';
    const reaction = record.reaction;
    if (!isUuid(gistId) || !isGistReaction(reaction)) return null;
    return { kind: 'gist_reaction', gistId, reaction, savedAt };
  }
  if (kind === 'wallet_accept_response') {
    const requestId = typeof record.requestId === 'string' ? record.requestId.trim() : '';
    const responseId = typeof record.responseId === 'string' ? record.responseId.trim() : '';
    if (!isUuid(requestId) || !isUuid(responseId)) return null;
    return { kind: 'wallet_accept_response', requestId, responseId, savedAt };
  }
  if (kind === 'wallet_project_contribute') {
    const projectId = typeof record.projectId === 'string' ? record.projectId.trim() : '';
    const obligationId = typeof record.obligationId === 'string' ? record.obligationId.trim() : '';
    const amountMajor = record.amountMajor;
    if (!isUuid(projectId) || !isUuid(obligationId)) return null;
    if (typeof amountMajor !== 'number' || !Number.isFinite(amountMajor) || amountMajor <= 0) {
      return null;
    }
    return {
      kind: 'wallet_project_contribute',
      projectId,
      obligationId,
      amountMajor,
      savedAt,
    };
  }
  return null;
}

export function readPendingFollowUp(): PendingFollowUp | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const valid = validatePendingFollowUp(parsed);
    if (!valid) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return valid;
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function savePendingFollowUp(input: PendingFollowUpInput): boolean {
  const next = { ...input, savedAt: Date.now() };
  const validated = validatePendingFollowUp(next);
  if (!validated) return false;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
  return true;
}

export function clearPendingFollowUp(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

export function consumePendingFollowUp(): PendingFollowUp | null {
  const followUp = readPendingFollowUp();
  clearPendingFollowUp();
  return followUp;
}