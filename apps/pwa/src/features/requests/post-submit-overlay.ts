export type PostSubmitOverlayPhase = 'video' | 'photo' | 'posting';

export type PostSubmitOverlayModel = {
  open: boolean;
  phase: PostSubmitOverlayPhase;
  /** 0–100 when known; null = indeterminate bar */
  progressPercent: number | null;
  label: string;
};

export const POST_SUBMIT_OVERLAY_IDLE: PostSubmitOverlayModel = {
  open: false,
  phase: 'posting',
  progressPercent: null,
  label: '',
};

export type PostSubmitFlowContext = 'request' | 'project' | 'gist';

export function postingPhaseLabel(context: PostSubmitFlowContext, isEdit: boolean): string {
  if (context === 'gist') {
    return 'Posting your gist…';
  }
  if (context === 'project') {
    return isEdit ? 'Saving your project…' : 'Posting your project…';
  }
  return isEdit ? 'Saving your request…' : 'Posting your request…';
}