import { describe, expect, it } from 'vitest';
import { candidates, context } from '../engine/__fixtures__/scenario';
import { suggest } from '../engine/suggest';
import type { Suggestion } from '../engine/types';
import { alarmTime, backText, clock, startChecklist, tourReportText, turnAroundTime, whatsappUrl } from './tourReport';

const r = suggest(context());
const all = [...r.suggestions, ...(r.planB ? [r.planB] : [])];
const tour = all.find((s) => s.activity === 'ski_tour') as Suggestion;
const tourCandidate = candidates.find((c) => c.id === tour.candidateId)!;

describe('Tourenmeldung', () => {
  it('has route, parking with coordinates, start, planned return, risk and when to raise the alarm', () => {
    const text = tourReportText(tour, tourCandidate, 'https://example.test/#s=abc');
    const home = tour.schedule.at(-1)!;
    expect(text).toMatch(/^\*Tourenmeldung\* – /);
    expect(text).toContain(`Route: ${tourCandidate.name}`);
    expect(text).toMatch(/Startpunkt: \d+\.\d{5}, \d+\.\d{5} – https:\/\/www\.google\.com\/maps\/search\//);
    expect(text).toContain(`Abfahrt ${clock(tour.schedule[0]!.time)}`);
    expect(text).toContain(`zu Hause ${clock(home.time)}`);
    expect(text).toContain('Lawinenrisiko: ');
    expect(text).toContain('Dabei: LVS, Sonde, Schaufel');
    expect(text).toContain('Plan mit Karte: https://example.test/#s=abc');
    expect(text).toContain(`bis ${clock(home.time + 60)} nicht gemeldet`);
    expect(text).toContain('Rega 1414');
    expect(text).not.toMatch(/sicher/i);
    expect(alarmTime(tour)).toBe(home.time + 60);
  });

  it('opens WhatsApp with the text; «Bin zurück» is one tap', () => {
    expect(whatsappUrl('a b\nc')).toBe('https://wa.me/?text=a%20b%0Ac');
    expect(backText(tour)).toMatch(/^Bin zurück von «.+» – alles gut\.$/);
  });

  it('times on the second day of a two-day plan say «So»', () => {
    expect(clock(8 * 60)).toBe('08:00');
    expect(clock(24 * 60 + 8 * 60 + 30)).toBe('So 08:30');
  });

  it('short checklist before the start: bulletin and LVS only in avalanche terrain, turn-around time at the top', () => {
    const items = startChecklist(tour);
    expect(items[0]).toBe('Tourenmeldung geschickt');
    expect(items).toContain('Lawinenbulletin von heute gelesen');
    expect(items).toContain('LVS eingeschaltet, Gruppencheck gemacht');
    const top = tour.schedule.find((i) => i.kind === 'summit')!.time;
    expect(turnAroundTime(tour)).toBe(top + 30);
    expect(items).toContain(`Umkehrzeit: spätestens ${clock(top + 30)} oben, sonst umkehren`);
    expect(items.length).toBeLessThanOrEqual(6);
    const photo = all.find((s) => s.activity === 'photo');
    if (photo) {
      const p = startChecklist(photo);
      expect(p).not.toContain('LVS eingeschaltet, Gruppencheck gemacht');
      expect(p).toContain('Stirnlampe für den Weg im Dunkeln');
    }
  });
});
