import { describe, expect, it } from 'vitest';

import {
  applyHomeFeedRowFilters,
  DEFAULT_HOME_FEED_FILTER,
  requestMatchesServiceFilter,
} from '@/features/home/home-feed-filter';
import type { PublicProject } from '@/features/projects/project-browse-api';
import type { PublicRequest } from '@/features/requests/browse-api';
import type { HomeBrowseFeedRow } from '@/features/requests/use-home-browse-feed';
import type { RequestTag } from '@/features/requests/tags';

const plumbing: RequestTag = {
  id: '1',
  name: 'Plumbing',
  slug: 'plumbing',
  category: 'Home',
};

function requestRow(tagSlugs?: string[]): HomeBrowseFeedRow {
  return {
    kind: 'request',
    request: {
      request_id: 'r1',
      title: 'Fix sink',
      tag_slugs: tagSlugs,
    } as PublicRequest & { tag_slugs?: string[] },
  };
}

describe('home feed filters', () => {
  it('hides projects or requests independently', () => {
    const rows: HomeBrowseFeedRow[] = [
      requestRow(),
      { kind: 'project', project: { project_id: 'p1', title: 'Roof' } as PublicProject },
    ];

    const requestsOnly = applyHomeFeedRowFilters(rows, {
      ...DEFAULT_HOME_FEED_FILTER,
      showProjects: false,
    });
    expect(requestsOnly).toHaveLength(1);
    expect(requestsOnly[0]?.kind).toBe('request');

    const projectsOnly = applyHomeFeedRowFilters(rows, {
      ...DEFAULT_HOME_FEED_FILTER,
      showRequests: false,
    });
    expect(projectsOnly).toHaveLength(1);
    expect(projectsOnly[0]?.kind).toBe('project');
  });

  it('filters requests by selected services when tag slugs are present', () => {
    expect(requestMatchesServiceFilter(['Plumbing'], [plumbing])).toBe(true);
    expect(requestMatchesServiceFilter(['Electrical'], [plumbing])).toBe(false);
    expect(requestMatchesServiceFilter([], [plumbing])).toBe(false);
    expect(requestMatchesServiceFilter(['Plumbing'], [])).toBe(true);

    const rows = [requestRow(['Plumbing']), requestRow(['Electrical'])];
    const filtered = applyHomeFeedRowFilters(rows, {
      ...DEFAULT_HOME_FEED_FILTER,
      selectedServices: [plumbing],
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.kind).toBe('request');
  });
});