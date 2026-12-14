export const POST_OVERFLOW_REPORT_LABEL = 'Report';

export const OVERFLOW_ACTION_QUERY = 'overflowAction';
export const OVERFLOW_ACTION_REPORT = 'report';

export function postOverflowReportPath(entity: 'request' | 'project', entityId: string): string {
  const base = entity === 'request' ? `/request/${entityId}` : `/project/${entityId}`;
  return `${base}?${OVERFLOW_ACTION_QUERY}=${OVERFLOW_ACTION_REPORT}`;
}