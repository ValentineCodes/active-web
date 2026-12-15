import { describe, expect, it } from 'vitest';

import { projectRespondCompensationMajor } from '@/features/projects/project-responses-api';
import { counterOfferForRpc } from '@/features/requests/responses-api';

describe('projectRespondCompensationMajor', () => {
  it('uses budget when counter-offer accepts the posted budget', () => {
    expect(counterOfferForRpc(15_000, '15000')).toBeNull();
    expect(projectRespondCompensationMajor(null, 15_000)).toBe(15_000);
  });

  it('sends explicit compensation when the worker counters below budget', () => {
    expect(counterOfferForRpc(15_000, '14000')).toBe(14_000);
    expect(projectRespondCompensationMajor(14_000, 15_000)).toBe(14_000);
  });
});