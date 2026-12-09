const PROJECT_VOTE_LEGACY_PATH =
  /^\/project\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/vote\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i;

function projectDecisionsTabHref(projectId: string) {
  return `/project/${projectId}?tab=decisions`;
}

/** Map inbox / push URLs to in-app routes (legacy vote screen → Decisions tab). */
export function resolveNotificationInboxHref(
  url: string | null | undefined,
  options?: {
    type?: string | null;
    metadata?: Record<string, unknown> | null;
  },
): string | null {
  const trimmed = url?.trim();
  if (trimmed) {
    const pathOnly = trimmed.split('?')[0] ?? trimmed;
    const legacyVote = PROJECT_VOTE_LEGACY_PATH.exec(pathOnly);
    if (legacyVote) {
      return projectDecisionsTabHref(legacyVote[1]!);
    }
    if (pathOnly.startsWith('/project/') && trimmed.includes('tab=decisions')) {
      return trimmed;
    }
    return trimmed;
  }

  const type = options?.type ?? '';
  if (
    type === 'project_vote_requested' ||
    type === 'project_vote_passed' ||
    type === 'project_vote_failed'
  ) {
    const projectId = options?.metadata?.project_id;
    if (typeof projectId === 'string' && projectId.length > 0) {
      return projectDecisionsTabHref(projectId);
    }
  }

  return null;
}