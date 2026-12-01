import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { candidates } from '../engine/__fixtures__/scenario';
import { PlannerDB } from './db';
import { IMAGE_LOOKUP_VERSION, IMAGE_WIDTH, placeImage, type PlaceImage } from './placeImages';

let db: PlannerDB;
let n = 0;
beforeEach(async () => {
  db = new PlannerDB(`img-${n++}`);
  await db.open();
});
afterEach(async () => {
  await db.delete();
});

const NOW = new Date('2026-12-01T10:00:00Z');
const old: PlaceImage = { url: 'https://upload.wikimedia.org/x/320px-Berg.jpg', title: 'Berg', pageUrl: 'https://de.wikipedia.org/wiki/Berg', file: 'Berg.jpg' };

describe('place picture cache', () => {
  it('asks for pictures sharp on a phone', () => {
    expect(IMAGE_WIDTH).toBeGreaterThanOrEqual(960);
  });

  it('looks up small pictures of an older lookup again; offline the old one stays', async () => {
    const c = candidates[0]!;
    await db.imageCache.put({ id: c.id, fetchedAt: NOW.toISOString(), v: IMAGE_LOOKUP_VERSION - 1, image: old });
    let calls = 0;
    const offline = async () => {
      calls++;
      throw new TypeError('Failed to fetch');
    };
    expect(await placeImage(db, c, NOW, offline)).toEqual(old);
    expect(calls).toBeGreaterThan(0);
  });

  it('a lookup that finds nothing keeps the picture found before', async () => {
    const c = candidates[0]!;
    await db.imageCache.put({ id: c.id, fetchedAt: NOW.toISOString(), v: IMAGE_LOOKUP_VERSION - 1, image: old });
    const empty = async () => ({ ok: true, json: async () => ({}) });
    expect(await placeImage(db, c, NOW, empty)).toEqual(old);
    expect((await db.imageCache.get(c.id))?.v).toBe(IMAGE_LOOKUP_VERSION);
  });

  it('current entries come from the cache', async () => {
    const c = candidates[0]!;
    await db.imageCache.put({ id: c.id, fetchedAt: NOW.toISOString(), v: IMAGE_LOOKUP_VERSION, image: old });
    let calls = 0;
    const counting = async () => {
      calls++;
      return { ok: true, json: async () => ({}) };
    };
    expect(await placeImage(db, c, NOW, counting)).toEqual(old);
    expect(calls).toBe(0);
  });
});
