import { describe, expect, it } from 'vitest';

import {
  DEFAULT_HOME_FEED_FILTER,
  homeFeedServiceFilterLabels,
  homeFeedFilterQueryKey,
  homeFeedShowsOnlyGists,
  parsePersistedHomeFeedFilter,
  requestMatchesServiceFilter,
} from '@/features/home/home-feed-filter';
import type { RequestTag } from '@/features/requests/tags';

const plumbing: RequestTag = {
  id: '1',
  name: 'Plumbing',
  slug: 'plumbing',
  category: 'Home',
};

describe('home feed filters', () => {
  it('parses persisted filter JSON', () => {
    expect(parsePersistedHomeFeedFilter(null)).toBeNull();
    expect(
      parsePersistedHomeFeedFilter({
        sort: 'nearest',
        showRequests: true,
        showProjects: false,
        showGists: false,
        selectedServices: [plumbing],
      }),
    ).toEqual({
      sort: 'nearest',
      showRequests: true,
      showProjects: false,
      showGists: false,
      selectedServices: [plumbing],
    });
  });

  it('builds service label needles for browse RPCs', () => {
    expect(homeFeedServiceFilterLabels([])).toEqual([]);
    expect(homeFeedServiceFilterLabels([plumbing]).sort()).toEqual(['Plumbing', 'plumbing'].sort());
  });

  it('matches requests by selected services when tag labels are present', () => {
    expect(requestMatchesServiceFilter(['Plumbing'], [plumbing])).toBe(true);
    expect(requestMatchesServiceFilter(['Electrical'], [plumbing])).toBe(false);
    expect(requestMatchesServiceFilter([], [plumbing])).toBe(false);
    expect(requestMatchesServiceFilter(['Plumbing'], [])).toBe(true);
    expect(DEFAULT_HOME_FEED_FILTER.showRequests).toBe(true);
    expect(DEFAULT_HOME_FEED_FILTER.showProjects).toBe(true);
    expect(DEFAULT_HOME_FEED_FILTER.showGists).toBe(true);
  });

  it('defaults showGists when missing from persisted JSON', () => {
    const parsed = parsePersistedHomeFeedFilter({
      sort: 'latest',
      showRequests: true,
      showProjects: true,
      selectedServices: [],
    });
    expect(parsed?.showGists).toBe(true);
  });

  it('builds stable filter query keys', () => {
    const keyA = homeFeedFilterQueryKey(DEFAULT_HOME_FEED_FILTER);
    const keyB = homeFeedFilterQueryKey({
      ...DEFAULT_HOME_FEED_FILTER,
      showRequests: false,
      showProjects: false,
    });
    expect(keyA).not.toBe(keyB);
  });

  it('detects gists-only filter for services UI', () => {
    expect(
      homeFeedShowsOnlyGists({
        ...DEFAULT_HOME_FEED_FILTER,
        showRequests: false,
        showProjects: false,
        showGists: true,
      }),
    ).toBe(true);
    expect(
      homeFeedShowsOnlyGists({
        ...DEFAULT_HOME_FEED_FILTER,
        showGists: true,
      }),
    ).toBe(false);
  });
});