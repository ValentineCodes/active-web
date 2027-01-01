'use client';

import type { ReactNode } from 'react';

import AppLink from '@/components/AppLink';
import { Avatar } from '@/components/ui/Avatar';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { GistPostFeelGlyph } from '@/components/gist/GistPostFeelGlyph';
import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import type { PublicProject } from '@/features/projects/project-browse-api';
import type { PublicRequest } from '@/features/requests/browse-api';
import { useTopGists, useTopWorkers } from '@/features/search/highlights-api';
import type { ServiceSection } from '@/features/search/service-sections';
import { formatAgo, formatCoarseLocationLabel } from '@/lib/format';
import type { Position } from '@/lib/geolocation';
import { useColors } from '@/theme/ThemeProvider';
import { gistDetailHref } from '@/views/GistDetailPage';

const ROW_CLASS = 'flex w-full flex-row items-center gap-3 py-3 text-left active:opacity-90';

function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-row items-center justify-between gap-3">
      <h2 className="text-2xl font-bold text-ink">{title}</h2>
      {action}
    </div>
  );
}

function GroupedList({ children }: { children: ReactNode }) {
  return (
    <ul className="rounded-[22px] bg-surface px-3 [&>li+li]:border-t [&>li+li]:border-hairline">
      {children}
    </ul>
  );
}

export function TopWorkers() {
  const workers = useTopWorkers();
  if (!workers.data?.length) return null;

  return (
    <section>
      <SectionTitle title="Top workers" />
      <div className="-mx-5 flex flex-row gap-3 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {workers.data.map((worker) => (
          <AppLink
            key={worker.user_id}
            href={`/u/${worker.username}`}
            className="flex w-40 shrink-0 flex-col items-start rounded-[22px] border border-hairline bg-surface p-3.5 active:opacity-90"
          >
            <Avatar size="m" path={worker.avatar_path} name={worker.display_name} />
            <p className="mt-2 w-full truncate font-bold text-ink">{worker.display_name}</p>
            <p className="w-full truncate text-sm text-muted">@{worker.username}</p>
            {worker.rating_average != null ? (
              <p className="mt-2 text-sm font-bold text-active">
                ★ {Number(worker.rating_average).toFixed(1)}
              </p>
            ) : null}
            <p className="text-sm text-muted">{worker.jobs_completed} completed</p>
          </AppLink>
        ))}
      </div>
    </section>
  );
}

export function TopGists({ position }: { position: Position | null }) {
  const colors = useColors();
  const gists = useTopGists();
  if (!gists.data?.length) return null;

  return (
    <section>
      <SectionTitle title="Top gists" />
      <GroupedList>
        {gists.data.map((gist) => {
          const feel = gist.feel as GistPostFeel;
          const city = gist.location_label?.split(',').at(-1)?.trim();
          return (
            <li key={gist.gist_id}>
              <AppLink href={gistDetailHref(gist.gist_id, position)} className={ROW_CLASS}>
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-active/5 text-xl"
                  aria-hidden
                >
                  <GistPostFeelGlyph feel={feel} size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-ink">{gist.title}</span>
                  <span className="block truncate text-sm text-muted">
                    {[city, formatAgo(gist.posted_at)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span
                  className="inline-flex items-center gap-1 text-sm font-bold text-active"
                  aria-label={`${gist.chat_message_count} messages`}
                >
                  <IonIcon icon={ionIcons['chatbubbles-outline']} size={16} color={colors.active} />
                  {gist.chat_message_count}
                </span>
              </AppLink>
            </li>
          );
        })}
      </GroupedList>
    </section>
  );
}

export function ServiceRequestSections({
  sections,
  onOpenRequest,
  onSearchService,
}: {
  sections: ServiceSection<PublicRequest>[];
  onOpenRequest: (request: PublicRequest) => void;
  onSearchService: (title: string) => void;
}) {
  const colors = useColors();

  return sections.map((section) => (
    <section key={section.title}>
      <SectionTitle
        title={section.title}
        action={
          section.searchable ? (
            <button
              type="button"
              aria-label={`Search ${section.title}`}
              onClick={() => onSearchService(section.title)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-70"
            >
              <IonIcon icon={ionIcons['search-outline']} size={20} color={colors.ink} />
            </button>
          ) : null
        }
      />
      <GroupedList>
        {section.requests.map((request) => (
          <li key={request.request_id}>
            <button type="button" onClick={() => onOpenRequest(request)} className={ROW_CLASS}>
              <Avatar
                size="sm"
                path={request.requester_avatar_path}
                name={request.requester_display_name}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-ink">{request.title}</span>
                <span className="block truncate text-sm text-muted">
                  {request.requester_display_name ?? 'Someone nearby'}
                </span>
                <span className="mt-0.5 flex flex-row items-center gap-1 text-sm text-muted">
                  <IonIcon icon={ionIcons['location-outline']} size={14} color={colors.muted} />
                  <span className="truncate">
                    {[
                      request.location_label
                        ? formatCoarseLocationLabel(request.location_label)
                        : null,
                      request.posted_at ? formatAgo(request.posted_at) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </GroupedList>
    </section>
  ));
}

export function OpenProjects({ projects }: { projects: PublicProject[] }) {
  if (!projects.length) return null;

  return (
    <section>
      <SectionTitle title="Projects" />
      <GroupedList>
        {projects.map((project) => (
          <li key={project.project_id}>
            <AppLink href={`/project/${project.project_id}`} className={ROW_CLASS}>
              <Avatar
                size="sm"
                path={project.creator_avatar_path}
                name={project.creator_display_name}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-ink">{project.title}</span>
                <span className="block truncate text-sm text-muted">
                  {project.creator_display_name ?? 'Collaborator'}
                </span>
              </span>
            </AppLink>
          </li>
        ))}
      </GroupedList>
    </section>
  );
}
