import { describe, expect, it } from 'vitest';
import type { SnowStation } from './snow';
import { snowAlong } from './snowProfile';

const centre = { lat: 47, lon: 8.7 };
// Two stations at the same distance (about 4 km) north and south of the centre.
const st = (n: string, e: number, hs: number, lat = 47.036, d = '2026-12-14'): SnowStation => ({ c: n, n, lat, lon: 8.7, e, d, hs, hn3: 0 });
const TODAY = '2026-12-14';
const pts = (...h: number[]) => h.map((x, i) => [i * 500, x] as const);

describe('snow depth along the elevation profile', () => {
  it('reads the height trend of the stations, rounded to 10 cm', () => {
    const r = snowAlong(pts(1500, 1750, 2000), centre, [st('Unten', 1500, 50), st('Oben', 2000, 100, 46.964)], TODAY)!;
    expect(r.depths).toEqual([50, 80, 100]);
    expect(r.stations.map((s) => s.name).sort()).toEqual(['Oben', 'Unten']);
  });

  it('no estimate far above or below all stations', () => {
    const r = snowAlong(pts(1000, 1500, 2000, 2500), centre, [st('Unten', 1500, 50), st('Oben', 2000, 100, 46.964)], TODAY)!;
    expect(r.depths).toEqual([undefined, 50, 100, undefined]);
  });

  it('less snow higher up gives no trend, only the mean; no snow is 0', () => {
    const r = snowAlong(pts(1500, 2000), centre, [st('Unten', 1500, 80), st('Oben', 2000, 40, 46.964)], TODAY)!;
    expect(r.depths).toEqual([60, 60]);
    const bare = snowAlong(pts(1200, 1300), centre, [st('A', 1200, 0), st('B', 1300, 0, 46.964)], TODAY)!;
    expect(bare.depths).toEqual([0, 0]);
  });

  it('nothing with fewer than two current stations in reach', () => {
    expect(snowAlong(pts(1500), centre, [st('Unten', 1500, 50)], TODAY)).toBeUndefined();
    // too far away (about 33 km) and too old
    expect(snowAlong(pts(1500), centre, [st('Unten', 1500, 50), st('Weit', 1600, 60, 47.3)], TODAY)).toBeUndefined();
    expect(snowAlong(pts(1500), centre, [st('Unten', 1500, 50), st('Alt', 1600, 60, 46.964, '2026-12-01')], TODAY)).toBeUndefined();
  });

  it('nearer stations count more', () => {
    // same height: the near station dominates the mean
    const r = snowAlong(pts(1500), centre, [st('Nah', 1500, 100, 47.005), st('Fern', 1550, 0, 47.17)], TODAY)!;
    expect(r.depths[0]).toBeGreaterThanOrEqual(70);
    expect(r.stations[0]!.name).toBe('Nah');
  });
});
