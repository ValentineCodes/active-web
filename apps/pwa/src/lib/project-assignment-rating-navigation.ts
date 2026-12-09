export function projectAssignmentRateHref(
  projectId: string,
  assignmentId: string,
  options?: { returnTo?: string },
) {
  const path = `/project/${projectId}/assignment/${assignmentId}/rate`;
  const returnTo = options?.returnTo?.trim();
  if (!returnTo) return path;
  const params = new URLSearchParams({ returnTo });
  return `${path}?${params.toString()}`;
}

export function projectAssignmentReturnToFromSearch(search: URLSearchParams): string | null {
  const raw = search.get('returnTo')?.trim();
  return raw && raw.startsWith('/') ? raw : null;
}