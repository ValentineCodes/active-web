export const POST_OVERFLOW_SHARE_LABEL = 'Share';
export const POST_OVERFLOW_REPORT_LABEL = 'Report';

export const OVERFLOW_ACTION_QUERY = 'overflowAction';
export const OVERFLOW_ACTION_REPORT = 'report';

export function isPostOverflowShareAction(action: { label: string }): boolean {
  return action.label === POST_OVERFLOW_SHARE_LABEL;
}

export function postOverflowReportPath(
  entity: 'request' | 'project' | 'gist',
  entityId: string,
): string {
  const base =
    entity === 'request'
      ? `/request/${entityId}`
      : entity === 'gist'
        ? `/gist/${entityId}`
        : `/project/${entityId}`;
  return `${base}?${OVERFLOW_ACTION_QUERY}=${OVERFLOW_ACTION_REPORT}`;
}