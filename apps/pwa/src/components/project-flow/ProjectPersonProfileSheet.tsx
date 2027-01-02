'use client';

import { useState } from 'react';

import { PersonProfileSheet } from '@/components/profile/PersonProfileSheet';
import type { ProjectPerson } from '@/features/projects/project-funding-api';

/** The profile sheet for someone listed on a project. Open while `person` is set. */
export function ProjectPersonProfileSheet({
  person,
  onClose,
}: {
  person: ProjectPerson | null;
  onClose: () => void;
}) {
  // Keeps the content in place while the sheet animates closed.
  const [shown, setShown] = useState(person);
  if (person && person !== shown) setShown(person);

  return (
    <PersonProfileSheet
      open={person !== null}
      onClose={onClose}
      profile={
        shown && {
          userId: shown.user_id,
          displayName: shown.name,
          avatarPath: shown.avatar_path,
          bio: shown.bio ?? null,
          ratingAverage: shown.rating_average ?? null,
          ratingCount: shown.rating_count ?? null,
        }
      }
    />
  );
}
