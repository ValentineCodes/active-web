import { resolveRequestTagsFromApiLabels, type RequestTag } from '@/features/requests/tags';

export const SERVICE_SECTION_SIZE = 3;
const UNTAGGED_TITLE = 'Other requests';

export type ServiceSection<T> = { title: string; requests: T[]; searchable: boolean };

/** Groups requests under their first service, busiest first and untagged last. */
export function buildServiceSections<T extends { tag_slugs?: string[] | null }>(
  requests: T[],
  catalogue: RequestTag[],
  selected: RequestTag[] = [],
): ServiceSection<T>[] {
  const wanted = new Set(selected.map((tag) => tag.name));
  const sections = new Map<string, T[]>();

  for (const request of requests) {
    const tags = resolveRequestTagsFromApiLabels(request.tag_slugs ?? [], catalogue);
    // With services picked, file the request under the one that matched.
    const tag = tags.find((item) => wanted.has(item.name)) ?? tags[0];
    const title = tag?.name ?? UNTAGGED_TITLE;
    const list = sections.get(title);
    if (list) list.push(request);
    else sections.set(title, [request]);
  }

  return [...sections]
    .sort(([a, listA], [b, listB]) => {
      if (a === UNTAGGED_TITLE) return 1;
      if (b === UNTAGGED_TITLE) return -1;
      return listB.length - listA.length || a.localeCompare(b);
    })
    .map(([title, list]) => ({
      title,
      requests: list.slice(0, SERVICE_SECTION_SIZE),
      searchable: title !== UNTAGGED_TITLE,
    }));
}
