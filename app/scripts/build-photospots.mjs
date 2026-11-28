// Builds public/catalog/photospots.json: viewpoints for sunrise and sunset at the highest point of the
// signposted snowshoe trails (ASTRA / SchweizMobil) – reachable in winter on a marked trail, without
// an avalanche rating. Per trail: highest point and walking time from the height profile, the name of
// a summit there (swissNAMES3D), and whether the horizon is open towards the winter sunrise (south-east)
// and sunset (south-west).
// Run after build-catalog.mjs: node scripts/build-photospots.mjs   (Node 24, no dependencies)
// Data: © swisstopo (swissALTI3D, swissNAMES3D), ASTRA / SchweizMobil. Open data (OGD).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gpxFileName } from './catalog-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROUTES = join(HERE, '..', 'public', 'catalog', 'routes.json');
const LINES = join(HERE, 'route-lines.json');
const OUT = join(HERE, '..', 'public', 'catalog', 'photospots.json');
const API = 'https://api3.geo.admin.ch/rest/services';

/** Walking on snowshoes: km/h on the flat, m/h uphill (Swiss formula: max + half of min). */
const FLAT_KMH = 3;
const UP_MH = 300;
/** A spot: at most this walk from the start, at least this much above it. */
const MAX_APPROACH_MIN = 90;
const MIN_ABOVE_START = 120;
/** Winter sun: azimuth of sunrise and sunset (°), horizon open if at most this high (°). */
const SUNRISE_AZ = 122;
const SUNSET_AZ = 238;
const OPEN_HORIZON_DEG = 4;
const HORIZON_KM = 20;
/** Spots closer than this (m) are the same place. */
const SAME_M = 800;
const SUMMIT_TYPES = new Set(['Gipfel', 'Hauptgipfel', 'Alpiner Gipfel', 'Huegel']);
const PLACE_TYPES = new Set(['Grat', 'Pass', 'Felskopf', 'Flurname swisstopo', 'Alp']);

async function getJson(url, init, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { 'User-Agent': 'wochenend-planer-photospots', ...(init?.headers ?? {}) } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 1000 * i));
    }
  }
}

function decodePolyline(s) {
  const pts = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let shift = 0;
    let result = 0;
    let b;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += next();
    lon += next();
    pts.push([lat / 1e5, lon / 1e5]);
  }
  return pts;
}

function lv95([lat, lon]) {
  const phi = (lat * 3600 - 169028.66) / 10000;
  const lam = (lon * 3600 - 26782.5) / 10000;
  return [
    Math.round(2600072.37 + 211455.93 * lam - 10938.51 * lam * phi - 0.36 * lam * phi * phi - 44.54 * lam ** 3),
    Math.round(1200147.07 + 308807.95 * phi + 3745.25 * lam * lam + 76.63 * phi * phi - 194.56 * lam * lam * phi + 119.79 * phi ** 3),
  ];
}
function wgs84(e, n) {
  const y = (e - 2600000) / 1e6;
  const x = (n - 1200000) / 1e6;
  const lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
  const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x * x * x;
  return { lat: Math.round(((lat * 100) / 36) * 1e5) / 1e5, lon: Math.round(((lon * 100) / 36) * 1e5) / 1e5 };
}

async function profile(coordinates, samples) {
  const j = await getJson(`${API}/profile.json?sr=2056&nb_points=${samples}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'LineString', coordinates }),
  });
  return (Array.isArray(j) ? j : []).map((p) => ({ d: p.dist, h: p.alts?.COMB ?? p.alts?.DTM2 ?? p.alts?.DTM25, e: p.easting, n: p.northing })).filter((p) => typeof p.h === 'number');
}

/** Highest point along the trail, distance and ascent to it. */
async function highPoint(lines) {
  const all = lines.flat();
  const step = Math.max(1, Math.ceil(all.length / 300));
  const coords = all.filter((_, i) => i % step === 0 || i === all.length - 1).map(lv95);
  const p = await profile(coords, 300);
  if (p.length < 3) return undefined;
  let top = 0;
  for (let i = 1; i < p.length; i++) if (p[i].h > p[top].h) top = i;
  let ascent = 0;
  let ref = p[0].h;
  for (let i = 1; i <= top; i++) {
    if (p[i].h - ref >= 5) (ascent += p[i].h - ref), (ref = p[i].h);
    else if (ref - p[i].h >= 5) ref = p[i].h;
  }
  return { start: p[0], top: p[top], km: p[top].d / 1000, ascent: Math.round(ascent) };
}

/** Highest angle of the terrain above the horizontal towards `az` (°), earth curvature included. */
async function horizon(e, n, h0, az) {
  const rad = (az * Math.PI) / 180;
  const to = [Math.round(e + Math.sin(rad) * HORIZON_KM * 1000), Math.round(n + Math.cos(rad) * HORIZON_KM * 1000)];
  const p = await profile([[e, n], to], 200);
  let max = -90;
  for (const q of p) {
    if (q.d < 250) continue;
    const drop = (q.d * q.d * 0.87) / (2 * 6371000);
    max = Math.max(max, (Math.atan2(q.h - drop - (h0 + 2), q.d) * 180) / Math.PI);
  }
  return Math.round(max * 10) / 10;
}

/** A summit within 500 m, else the nearest ridge, pass or field name within 300 m. */
async function spotName(e, n) {
  const b = [e - 500, n - 500, e + 500, n + 500].join(',');
  const q = new URLSearchParams({ geometryType: 'esriGeometryEnvelope', geometry: b, imageDisplay: '600,600,96', mapExtent: b, tolerance: '0', layers: 'all:ch.swisstopo.swissnames3d', returnGeometry: 'true', geometryFormat: 'geojson', sr: '2056', limit: '100', lang: 'de' });
  const j = await getJson(`${API}/api/MapServer/identify?${q}`);
  const near = (types, radius) => {
    let best;
    for (const f of j.results ?? []) {
      if (!types.has(f.properties?.objektart) || !f.properties?.name) continue;
      // Points, or the first vertex of lines and areas (ridges, fields).
      let c = f.geometry?.coordinates;
      while (Array.isArray(c?.[0])) c = c[0];
      if (!Array.isArray(c)) continue;
      const d = Math.hypot(c[0] - e, c[1] - n);
      if (d <= radius && (!best || d < best.d)) best = { d, name: f.properties.name };
    }
    return best?.name;
  };
  return near(SUMMIT_TYPES, 500) ?? near(PLACE_TYPES, 300);
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch (e) {
          out[i] = undefined;
          console.warn(`\n${items[i].id}: ${e.message}`);
        }
        if (++done % 20 === 0) process.stdout.write(`\r  ${done}/${items.length}`);
      }
    }),
  );
  process.stdout.write(`\r  ${items.length}/${items.length}\n`);
  return out;
}

const trails = JSON.parse(readFileSync(ROUTES, 'utf8')).entries.filter((e) => e.source === 'ASTRA/SchweizMobil' && e.signposted && e.track);
const lines = JSON.parse(readFileSync(LINES, 'utf8')).routes;
console.log(`${trails.length} signalisierte Schneeschuhtrails`);

const found = await mapLimit(trails, 6, async (t) => {
  const route = lines[gpxFileName(t.track)];
  if (!route) return undefined;
  const hp = await highPoint(route.l.map(decodePolyline));
  if (!hp || hp.top.h - hp.start.h < MIN_ABOVE_START) return undefined;
  const flat = (hp.km / FLAT_KMH) * 60;
  const up = (hp.ascent / UP_MH) * 60;
  const approach = Math.round((Math.max(flat, up) + Math.min(flat, up) / 2) / 5) * 5;
  if (approach > MAX_APPROACH_MIN) return undefined;
  const [east, west] = [await horizon(hp.top.e, hp.top.n, hp.top.h, SUNRISE_AZ), await horizon(hp.top.e, hp.top.n, hp.top.h, SUNSET_AZ)];
  const morning = east <= OPEN_HORIZON_DEG;
  const evening = west <= OPEN_HORIZON_DEG;
  if (!morning && !evening) return undefined;
  const name = await spotName(hp.top.e, hp.top.n);
  return {
    id: `spot-${t.id}`,
    name: name ?? `${t.name.replace(/[\s-]*Schneeschuh[-\s]?(trail|weg|wanderweg|route|tour|runde)\b/gi, '').replace(/^(Schneeschuh[-\s]?)?(Trail|Rundweg|Weg)\s+/i, '').trim() || t.name}`,
    trailId: t.id,
    trailName: t.name,
    valley: { ...wgs84(hp.start.e, hp.start.n), elevation: Math.round(hp.start.h) },
    spot: { ...wgs84(hp.top.e, hp.top.n), elevation: Math.round(hp.top.h) },
    approachMinutes: Math.max(10, approach),
    horizon: { east, west },
    slots: [...(morning ? ['morning'] : []), ...(evening ? ['evening'] : [])],
  };
});

// One spot per place: the shorter walk wins.
const spots = [];
for (const s of found.filter(Boolean).sort((a, b) => a.approachMinutes - b.approachMinutes)) {
  const [e, n] = lv95([s.spot.lat, s.spot.lon]);
  if (spots.some((o) => Math.hypot(...lv95([o.spot.lat, o.spot.lon]).map((v, i) => v - [e, n][i])) < SAME_M)) continue;
  spots.push(s);
}
spots.sort((a, b) => a.id.localeCompare(b.id));

if (existsSync(OUT)) {
  const old = JSON.parse(readFileSync(OUT, 'utf8')).spots?.length ?? 0;
  if (spots.length < old * 0.8) {
    console.error(`Nur ${spots.length} statt bisher ${old} Spots – Download vermutlich unvollständig, alte Liste bleibt.`);
    process.exit(1);
  }
}
writeFileSync(OUT, JSON.stringify({ format: 'wochenend-planer-photospots', version: 1, generatedAt: new Date().toISOString().slice(0, 10), attribution: 'Höhenmodell und Namen: © swisstopo · Trails: ASTRA / SchweizMobil', spots }));
console.log(`${spots.length} Fotospots → ${OUT} (Morgen ${spots.filter((s) => s.slots.includes('morning')).length}, Abend ${spots.filter((s) => s.slots.includes('evening')).length})`);
