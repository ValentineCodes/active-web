import { showAppToast } from '@/lib/toast';

export const PROJECT_EDIT_LOCKED_TITLE = 'This project can no longer be edited';

export const PROJECT_EDIT_LOCKED_MESSAGE =
  'Someone has already responded or contributed. To keep things fair, the details are now locked.';

const LOCKED_EDIT_MESSAGE = 'this project can no longer be edited';
const LOCKED_CANCEL_MESSAGE = 'this project can no longer be cancelled';

export function isProjectEditLockedError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('message' in error)) return false;
  const message = (error as { message: unknown }).message;
  if (typeof message !== 'string') return false;
  const lower = message.toLowerCase();
  return lower.includes(LOCKED_EDIT_MESSAGE) || lower.includes(LOCKED_CANCEL_MESSAGE);
}

export function showProjectEditLockedToast() {
  showAppToast(PROJECT_EDIT_LOCKED_MESSAGE, {
    type: 'warning',
    title: PROJECT_EDIT_LOCKED_TITLE,
  });
}