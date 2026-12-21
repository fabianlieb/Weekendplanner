import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG_RESORTS } from '../data/resorts';
import { nearestWebcams, windyWebcamsUrl, type Webcam } from './webcams';

const list = (JSON.parse(readFileSync('public/catalog/webcams.json', 'utf8')) as { webcams: Webcam[] }).webcams;
const resort = (id: string) => CATALOG_RESORTS.find((c) => c.id === `ski-${id}`)!;

describe('webcams', () => {
  it('the published list has names, Swiss coordinates and https links', () => {
    expect(list.length).toBeGreaterThan(80);
    for (const w of list) {
      expect(w.n.length).toBeGreaterThan(1);
      expect(w.u).toMatch(/^https:\/\//);
      expect(w.lat).toBeGreaterThan(45.7);
      expect(w.lat).toBeLessThan(47.9);
      expect(w.lon).toBeGreaterThan(5.8);
      expect(w.lon).toBeLessThan(10.6);
    }
  });

  it('the closest first, at most three, nothing far away', () => {
    const near = nearestWebcams(resort('corvatsch'), list);
    expect(near[0]?.n).toMatch(/Corvatsch|Murtel/);
    expect(near.length).toBeLessThanOrEqual(3);
    expect(near.every((w) => w.km <= 8)).toBe(true);
    expect([...near].sort((a, b) => a.km - b.km)).toEqual(near);
  });

  it('a place is named only once', () => {
    const at = { lat: 46.8, lon: 8.4, elevation: 1000 };
    const cam = (n: string, u: string): Webcam => ({ n, u, lat: 46.8, lon: 8.4 });
    expect(nearestWebcams({ valley: at, summit: at }, [cam('A', 'https://a/1'), cam('A', 'https://a/2'), cam('B', 'https://b')]).map((w) => w.n)).toEqual(['A', 'B']);
  });

  it('the map link carries only the rounded place', () => {
    expect(windyWebcamsUrl({ lat: 46.8012, lon: 8.4199 })).toBe('https://www.windy.com/-Webcams/webcams?46.80,8.42,12');
  });
});
