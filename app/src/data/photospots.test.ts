import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { candidates, context, profile } from '../engine/__fixtures__/scenario';
import { packingList } from '../engine/packing';
import { nearbyPhotoSpots } from '../engine/photoAddOn';
import { evaluateOptions, requiredEquipment, slotsFor } from '../engine/suggest';
import type { Candidate } from '../engine/types';
import { planDescription } from '../ui/description';
import { photoSpotCandidates, type SpotRow } from './catalog';

const routes = (JSON.parse(readFileSync('public/catalog/routes.json', 'utf8')) as { entries: Candidate[] }).entries.map((e) => ({ ...e, travelMinutes: {}, done: false, active: true }));
const rows = (JSON.parse(readFileSync('public/catalog/photospots.json', 'utf8')) as { spots: SpotRow[] }).spots;
const spots = photoSpotCandidates(rows, routes);

describe('Fotospots auf Schneeschuhtrails', () => {
  it('every spot is at the top of a signposted trail, with a walk of at most 90 min and its light', () => {
    expect(spots.length).toBeGreaterThan(30);
    const trails = new Map(routes.map((r) => [r.id, r]));
    for (const r of rows) {
      const t = trails.get(r.trailId);
      expect(t?.signposted).toBe(true);
      expect(r.approachMinutes).toBeLessThanOrEqual(90);
      expect(r.slots.length).toBeGreaterThan(0);
      expect(r.spot.elevation - r.valley.elevation).toBeGreaterThanOrEqual(120);
    }
    const s = spots[0]!;
    expect(s).toMatchObject({ kind: 'photo_spot', access: 'snowshoe_trail' });
    expect(s.track).toBeDefined();
    expect(requiredEquipment(s)).toEqual(['camera', 'snowshoes']);
    expect(slotsFor(s)).toEqual(rows[0]!.slots);
  });

  it('needs snowshoes: without them it is not suggested', () => {
    const spot = { ...spots.find((s) => s.photoSlots?.includes('morning'))!, travelMinutes: { home: 60 } };
    const all = [...candidates, spot];
    const without = evaluateOptions(context({ candidates: all, profile: { ...profile, equipment: profile.equipment.filter((e) => e !== 'snowshoes') } }));
    expect(without.excluded.find((e) => e.candidateId === spot.id)?.reasons).toContain('equipment_missing');
  });

  it('is an outing of its own, not a photo stop on a ski day; packing and description mention the snowshoes', () => {
    const near = { ...candidates[0]!, summit: spots[0]!.summit, valley: spots[0]!.valley };
    expect(nearbyPhotoSpots(near, spots).length).toBe(0);
    const s = spots[0]!;
    expect(packingList({ activity: 'photo', slot: 'morning', avalancheDependent: false }, s)).toEqual(expect.arrayContaining(['Schneeschuhe', 'Stöcke', 'Stirnlampe']));
    const text = planDescription({ activity: 'photo', slot: 'morning', candidateName: s.name, schedule: [{ time: 400, label: 'Ankunft am Fotospot', kind: 'spot' }] }, s);
    expect(text).toContain(`Rund ${s.approachMinutes} Minuten mit Schneeschuhen auf dem signalisierten Trail`);
    expect(text).not.toContain(') (');
  });
});
