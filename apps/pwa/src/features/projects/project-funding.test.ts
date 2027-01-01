import { describe, expect, it } from 'vitest';

import {
  projectCommitmentLimits,
  projectCommitmentPresets,
  projectFundingProgressPct,
} from '@/features/projects/project-funding';

describe('projectFundingProgressPct', () => {
  it('stops at 100 when contributions pass the estimate', () => {
    expect(projectFundingProgressPct(60_000_000, 50_000_000)).toBe(100);
    expect(projectFundingProgressPct(25, 100)).toBe(25);
    expect(projectFundingProgressPct(25, 0)).toBe(0);
  });
});

describe('projectCommitmentLimits', () => {
  const base = { amountKobo: 100_000, minContributionKobo: 10_000, myCommitmentKobo: 0 };

  it('applies the project minimum while enough remains', () => {
    expect(projectCommitmentLimits({ ...base, committedKobo: 0 })).toEqual({
      minKobo: 10_000,
      maxKobo: 100_000,
    });
  });

  it('allows an exact remainder below the minimum', () => {
    expect(projectCommitmentLimits({ ...base, committedKobo: 96_000 })).toEqual({
      minKobo: 4_000,
      maxKobo: 4_000,
    });
  });

  it('counts my own reservation as room I can use', () => {
    expect(
      projectCommitmentLimits({ ...base, committedKobo: 80_000, myCommitmentKobo: 30_000 }).maxKobo,
    ).toBe(50_000);
  });
});

describe('projectCommitmentPresets', () => {
  it('always includes the minimum and the maximum', () => {
    const presets = projectCommitmentPresets(100, 250_000);
    expect(presets[0]).toBe(100);
    expect(presets.at(-1)).toBe(250_000);
    expect(presets.length).toBeLessThanOrEqual(6);
  });

  it('is empty when nothing is needed', () => {
    expect(projectCommitmentPresets(0, 0)).toEqual([]);
  });
});
