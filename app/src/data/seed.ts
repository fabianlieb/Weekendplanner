// Start list: examples in Eastern/Central Switzerland and Graubünden.
// Coordinates and elevations are approximate (rounded) and MUST be checked by the user.
// No prices, no travel times (estimated until entered), nothing marked as done.
// Avalanche ratings are never part of the seed: they come from Skitourenguru, entered by hand.

import type { Candidate } from '../engine/types';

const CHECK = 'Beispiel aus der Startliste: Koordinaten, Höhen und Zeiten prüfen.';
const CHECK_TOUR = 'Beispiel aus der Startliste: Route, Startpunkt, Höhenmeter und Dauer im SAC-Tourenportal bzw. auf swisstopo prüfen.';
const CHECK_TRAIL_SIGNPOSTED = 'Beispiel: Signalisation und Trailöffnung vor Ort prüfen. Ohne bestätigte Signalisation «signalisiert» ausschalten.';

const base = { done: false, active: true, travelMinutes: {} } as const;

const LIFT_NOTE = 'Mit der Bergbahn: erste Bergfahrt und letzte Talfahrt im Editor eintragen (Fahrplan prüfen). Ohne diese Zeiten wird der Spot nicht vorgeschlagen.';

/**
 * How the photo spots of the start list are reached: by mountain railway or train from the valley
 * station (parking), then on foot from the top station. Also applied to spots already stored on the
 * device (db.ts, version 7), as long as their access was never set.
 */
export const SEED_PHOTO_ACCESS: Record<string, Pick<Candidate, 'access' | 'parking' | 'approachMinutes' | 'lift' | 'note'>> = {
  'seed-rigi': { access: 'lift', parking: { lat: 47.04889, lon: 8.54777 }, approachMinutes: 10, note: `Rigi Bahn ab Arth-Goldau. ${LIFT_NOTE}` },
  'seed-pilatus': { access: 'lift', parking: { lat: 47.03075, lon: 8.2788 }, approachMinutes: 10, note: `Pilatus-Bahnen ab Kriens. ${LIFT_NOTE}` },
  'seed-saentis': { access: 'lift', parking: { lat: 47.25666, lon: 9.31908 }, approachMinutes: 5, note: `Säntis-Schwebebahn ab Schwägalp. ${LIFT_NOTE}` },
  'seed-hoher-kasten': { access: 'lift', parking: { lat: 47.29666, lon: 9.45771 }, approachMinutes: 5, note: `Kastenbahn ab Brülisau. ${LIFT_NOTE}` },
  'seed-chaeserrugg': { access: 'lift', parking: { lat: 47.19477, lon: 9.30925 }, approachMinutes: 10, note: `Chäserrugg-Bahnen ab Unterwasser. ${LIFT_NOTE}` },
  'seed-uetliberg': {
    access: 'lift',
    parking: { lat: 47.37655, lon: 8.5356 },
    approachMinutes: 10,
    lift: { first: 6 * 60, last: 23 * 60, rideMinutes: 25 },
    note: 'S10 ab Zürich HB (SZU) bis Uetliberg, dann zu Fuss. Angenommen: erste Fahrt 06:00, letzte Talfahrt 23:00 – Fahrplan prüfen.',
  },
};

export const SEED_CANDIDATES: Candidate[] = [
  // --- Ski (Piste) ---------------------------------------------------------
  {
    ...base,
    id: 'seed-flumserberg',
    name: 'Flumserberg',
    kind: 'ski_resort',
    region: 'Sarganserland',
    valley: { lat: 47.0919, lon: 9.2836, elevation: 1400 },
    summit: { lat: 47.0775, lon: 9.2975, elevation: 2020 },
    durationHours: 7,
    note: CHECK,
  },
  {
    ...base,
    id: 'seed-laax',
    name: 'Laax',
    kind: 'ski_resort',
    region: 'Surselva',
    valley: { lat: 46.8094, lon: 9.2583, elevation: 1100 },
    summit: { lat: 46.8378, lon: 9.2181, elevation: 2228 },
    durationHours: 7,
    note: CHECK,
  },
  {
    ...base,
    id: 'seed-parsenn',
    name: 'Davos Parsenn',
    kind: 'ski_resort',
    region: 'Region Davos',
    valley: { lat: 46.8094, lon: 9.8389, elevation: 1560 },
    summit: { lat: 46.8333, lon: 9.8064, elevation: 2662 },
    durationHours: 7,
    note: CHECK,
  },
  {
    ...base,
    id: 'seed-hoch-ybrig',
    name: 'Hoch-Ybrig',
    kind: 'ski_resort',
    region: 'Ybrig',
    valley: { lat: 47.0228, lon: 8.8019, elevation: 1040 },
    summit: { lat: 47.0119, lon: 8.8294, elevation: 1850 },
    durationHours: 6,
    note: CHECK,
  },
  {
    ...base,
    id: 'seed-lenzerheide',
    name: 'Arosa Lenzerheide',
    kind: 'ski_resort',
    region: 'Mittelbünden',
    valley: { lat: 46.7272, lon: 9.5583, elevation: 1470 },
    summit: { lat: 46.7464, lon: 9.6131, elevation: 2860 },
    durationHours: 7,
    note: CHECK,
  },

  // --- Skitour --------------------------------------------------------------
  {
    ...base,
    id: 'seed-schwarzhorn',
    name: 'Schwarzhorn (Flüela)',
    kind: 'ski_tour',
    region: 'Region Davos',
    valley: { lat: 46.7856, lon: 9.9264, elevation: 1930 },
    summit: { lat: 46.7353, lon: 9.9603, elevation: 3146 },
    elevationGain: 1220,
    durationHours: 5.5,
    note: CHECK_TOUR,
  },
  {
    ...base,
    id: 'seed-pizol',
    name: 'Pizol',
    kind: 'ski_tour',
    region: 'Sarganserland',
    valley: { lat: 46.985, lon: 9.425, elevation: 2220 },
    summit: { lat: 46.9703, lon: 9.3967, elevation: 2844 },
    elevationGain: 700,
    durationHours: 4,
    note: `${CHECK_TOUR} Start ab Bergstation (Bahn).`,
  },
  {
    ...base,
    id: 'seed-spitzmeilen',
    name: 'Spitzmeilen',
    kind: 'ski_tour',
    region: 'Sarganserland',
    valley: { lat: 47.0919, lon: 9.2836, elevation: 1400 },
    summit: { lat: 47.0256, lon: 9.2381, elevation: 2501 },
    elevationGain: 1150,
    durationHours: 5.5,
    note: CHECK_TOUR,
  },

  // --- Schneeschuh -----------------------------------------------------------
  {
    ...base,
    id: 'seed-ibergeregg',
    name: 'Trail Ibergeregg',
    kind: 'snowshoe_trail',
    region: 'Ybrig',
    valley: { lat: 47.0156, lon: 8.7256, elevation: 1406 },
    summit: { lat: 47.0272, lon: 8.7406, elevation: 1600 },
    elevationGain: 250,
    durationHours: 2.5,
    signposted: true,
    eveningPossible: true,
    note: CHECK_TRAIL_SIGNPOSTED,
  },
  {
    ...base,
    id: 'seed-schatzalp',
    name: 'Trail Schatzalp',
    kind: 'snowshoe_trail',
    region: 'Region Davos',
    valley: { lat: 46.795, lon: 9.8203, elevation: 1560 },
    summit: { lat: 46.7969, lon: 9.8094, elevation: 1860 },
    elevationGain: 300,
    durationHours: 2,
    signposted: true,
    eveningPossible: true,
    note: CHECK_TRAIL_SIGNPOSTED,
  },
  {
    ...base,
    id: 'seed-flumserberg-trail',
    name: 'Trail Flumserberg',
    kind: 'snowshoe_trail',
    region: 'Sarganserland',
    valley: { lat: 47.0919, lon: 9.2836, elevation: 1400 },
    summit: { lat: 47.0767, lon: 9.2633, elevation: 1700 },
    elevationGain: 320,
    durationHours: 2.5,
    signposted: true,
    note: CHECK_TRAIL_SIGNPOSTED,
  },
  {
    ...base,
    id: 'seed-fronalpstock',
    name: 'Fronalpstock',
    kind: 'snowshoe_trail',
    region: 'Stoos',
    valley: { lat: 46.9772, lon: 8.6631, elevation: 1300 },
    summit: { lat: 46.9706, lon: 8.6408, elevation: 1922 },
    elevationGain: 650,
    durationHours: 4,
    signposted: false,
    note: `${CHECK} Nicht signalisiert eingetragen: braucht eine Skitourenguru-Farbe.`,
  },

  // --- Fotospots -----------------------------------------------------------
  // Valley point = low reference point for the fog sea heuristic.
  {
    ...base,
    id: 'seed-rigi',
    name: 'Rigi Kulm',
    kind: 'photo_spot',
    region: 'Zentralschweiz',
    valley: { lat: 47.0856, lon: 8.4419, elevation: 440 },
    summit: { lat: 47.0567, lon: 8.485, elevation: 1797 },
    durationHours: 1.5,
    ...SEED_PHOTO_ACCESS['seed-rigi'],
  },
  {
    ...base,
    id: 'seed-pilatus',
    name: 'Pilatus Kulm',
    kind: 'photo_spot',
    region: 'Zentralschweiz',
    valley: { lat: 47.0502, lon: 8.3093, elevation: 435 },
    summit: { lat: 46.9789, lon: 8.255, elevation: 2106 },
    durationHours: 1.5,
    ...SEED_PHOTO_ACCESS['seed-pilatus'],
  },
  {
    ...base,
    id: 'seed-saentis',
    name: 'Säntis',
    kind: 'photo_spot',
    region: 'Alpstein',
    valley: { lat: 47.3311, lon: 9.4089, elevation: 780 },
    summit: { lat: 47.2494, lon: 9.3433, elevation: 2502 },
    durationHours: 1.5,
    ...SEED_PHOTO_ACCESS['seed-saentis'],
  },
  {
    ...base,
    id: 'seed-hoher-kasten',
    name: 'Hoher Kasten',
    kind: 'photo_spot',
    region: 'Alpstein',
    valley: { lat: 47.3772, lon: 9.5478, elevation: 455 },
    summit: { lat: 47.2836, lon: 9.4867, elevation: 1791 },
    durationHours: 1.5,
    ...SEED_PHOTO_ACCESS['seed-hoher-kasten'],
  },
  {
    ...base,
    id: 'seed-chaeserrugg',
    name: 'Chäserrugg',
    kind: 'photo_spot',
    region: 'Toggenburg',
    valley: { lat: 47.1236, lon: 9.3122, elevation: 427 },
    summit: { lat: 47.1544, lon: 9.3131, elevation: 2262 },
    durationHours: 1.5,
    ...SEED_PHOTO_ACCESS['seed-chaeserrugg'],
  },
  {
    ...base,
    id: 'seed-uetliberg',
    name: 'Uetliberg',
    kind: 'photo_spot',
    region: 'Zürich',
    valley: { lat: 47.3769, lon: 8.5417, elevation: 408 },
    summit: { lat: 47.3497, lon: 8.4919, elevation: 870 },
    durationHours: 1,
    ...SEED_PHOTO_ACCESS['seed-uetliberg'],
  },
];
