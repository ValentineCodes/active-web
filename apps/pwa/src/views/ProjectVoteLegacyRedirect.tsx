'use client';

import { Navigate, useParams } from 'react-router-dom';

/** Old /project/:id/vote/:proposalId bookmarks and links → Decisions tab. */
export function ProjectVoteLegacyRedirect() {
  const { id } = useParams<{ id: string }>();
  if (!id?.trim()) {
    return <Navigate to="/home" replace />;
  }
  return <Navigate to={`/project/${id}?tab=decisions`} replace />;
}