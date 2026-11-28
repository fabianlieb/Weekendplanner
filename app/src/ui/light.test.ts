import { describe, expect, it } from 'vitest';
import type { AstroDay } from '../engine/types';
import { dayLight, lightPlace, lightText, planLight, upcomingLight } from './light';

const astro = (shift = 0): AstroDay => ({
  sunrise: 472 + shift,
  sunset: 1001 + shift,
  goldenMorning: { start: 472 + shift, end: 520 + shift },
  goldenEvening: { start: 950 + shift, end: 1001 + shift },
  blueMorning: { start: 433 + shift, end: 453 + shift },
  blueEvening: { start: 1015 + shift, end: 1041 + shift },
  moonIllumination: 0.4,
});
const point = { lat: 47, lon: 9, elevation: 2000 };

describe('Licht am Ziel', () => {
  it('one day: blue hour, sunrise, golden hour, sunset, blue hour – in order', () => {
    expect(dayLight(astro()).map(lightText)).toEqual(['Blue Hour 07:13–07:33', 'Sonnenaufgang 07:52', 'Golden Hour ab 15:50', 'Sonnenuntergang 16:41', 'Blue Hour 16:55–17:21']);
  });

  it('on the day: the next events from now; a running one still counts', () => {
    const events = dayLight(astro());
    expect(upcomingLight(events, 960).map(lightText)).toEqual(['Golden Hour ab 15:50', 'Sonnenuntergang 16:41', 'Blue Hour 16:55–17:21']);
    expect(upcomingLight(events, 1100)).toEqual([]);
  });

  it('two days: Saturday evening and Sunday morning at the hut', () => {
    const events = planLight({ date: '2026-12-05', slot: 'day', overnight: { hutName: 'H', returnDate: '2026-12-06', approachName: 'A' } }, point, () => astro());
    expect(events.map(lightText)).toEqual(['Golden Hour ab 15:50', 'Sonnenuntergang 16:41', 'Blue Hour 16:55–17:21', 'Blue Hour So 07:13–07:33', 'Sonnenaufgang So 07:52']);
    expect(lightPlace({ activity: 'ski_tour', overnight: { hutName: 'H', returnDate: '2026-12-06', approachName: 'A' } }, undefined)).toBe('bei der Hütte');
    expect(lightPlace({ activity: 'photo' }, undefined)).toBe('am Fotospot');
  });
});
