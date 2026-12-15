import { describe, expect, it } from 'vitest';

import type { PublicRequest } from '@/features/requests/browse-api';
import { proximityLabelForRequest } from '@/features/requests/proximity-label';

const baseRequest = {
  request_id: 'r1',
  requester_id: 'u1',
  requester_display_name: 'Alex',
  requester_avatar_path: null,
  title: 'Help',
  description: 'Need help',
  location_label: 'Lagos, Nigeria',
  distance_m: 6000,
} as PublicRequest;

describe('proximityLabelForRequest', () => {
  it('shows coarse location for the request owner', () => {
    expect(proximityLabelForRequest(baseRequest, true)).toBe('Lagos, Nigeria');
  });

  it('shows proximity phrasing for other viewers when distance is known', () => {
    expect(proximityLabelForRequest(baseRequest, false)).toBe('A few minutes away');
  });
});