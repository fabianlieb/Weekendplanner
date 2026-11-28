import { describe, expect, it } from 'vitest';
import { positionText, swissNumber } from './weekend/EmergencyView';

describe('emergency card', () => {
  it('formats Swiss coordinates for reading out', () => {
    expect(swissNumber(2600123)).toBe("2'600'123");
    expect(swissNumber(1200000)).toBe("1'200'000");
    const t = positionText({ lat: 46.95108, lon: 7.43864, accuracy: 8.4, altitude: 548.6 });
    expect(t).toMatch(/^LV95 2'600'\d{3} \/ 1'200'\d{3} · WGS84 46\.95108, 7\.43864 · Höhe ca\. 549 m · Genauigkeit ±8 m$/);
    expect(positionText({ lat: 46.95108, lon: 7.43864, accuracy: 20 })).not.toContain('Höhe');
  });
});
