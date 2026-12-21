import { describe, expect, it } from 'vitest';

import { offsetPositionNearby, type Position } from '@/lib/geolocation';

function distanceMeters(a: Position, b: Position): number {
  const earthRadiusM = 6_371_000;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusM * Math.asin(Math.min(1, Math.sqrt(h)));
}

describe('offsetPositionNearby', () => {
  it('moves the pin a short distance off the exact fix', () => {
    const origin = { latitude: 6.5244, longitude: 3.3792 };
    for (let i = 0; i < 30; i += 1) {
      const next = offsetPositionNearby(origin);
      const meters = distanceMeters(origin, next);
      expect(meters).toBeGreaterThanOrEqual(700);
      expect(meters).toBeLessThanOrEqual(1_600);
      expect(next.latitude).toBeGreaterThanOrEqual(-90);
      expect(next.latitude).toBeLessThanOrEqual(90);
      expect(next.longitude).toBeGreaterThanOrEqual(-180);
      expect(next.longitude).toBeLessThanOrEqual(180);
    }
  });
});
