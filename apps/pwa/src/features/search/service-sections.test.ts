import { describe, expect, it, vi } from 'vitest';

import { buildServiceSections } from '@/features/search/service-sections';

// The tag module reads its disk cache on import, which node has no storage for.
vi.mock('@/features/requests/tag-catalogue-storage', () => ({}));

const catalogue = [
  { id: '1', name: 'Carpentry', slug: 'carpentry', category: 'Home' },
  { id: '2', name: 'Plumbing', slug: 'plumbing', category: 'Home' },
];

describe('buildServiceSections', () => {
  it('orders services by volume, caps each, and keeps untagged last', () => {
    const sections = buildServiceSections(
      [
        { tag_slugs: [] },
        { tag_slugs: ['Plumbing'] },
        ...Array.from({ length: 4 }, () => ({ tag_slugs: ['carpentry'] })),
      ],
      catalogue,
    );

    expect(sections.map((section) => [section.title, section.requests.length])).toEqual([
      ['Carpentry', 3],
      ['Plumbing', 1],
      ['Other requests', 1],
    ]);
  });

  it('files a request under the selected service', () => {
    const sections = buildServiceSections(
      [{ tag_slugs: ['Carpentry', 'Plumbing'] }],
      catalogue,
      [catalogue[1]!],
    );

    expect(sections[0]?.title).toBe('Plumbing');
  });
});
