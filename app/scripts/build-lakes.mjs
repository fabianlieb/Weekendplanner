// Builds src/data/lakes.json: the larger Swiss lakes (≥ 0.5 km²) with a few points on the water and the
// lake level, for the «Aussicht auf den Walensee» line in the plan. Lakes hardly change, so this runs by
// hand: node scripts/build-lakes.mjs   (Node 24, no dependencies)
// Data: © swisstopo (swissNAMES3D, swissALTI3D), open data (OGD).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'lakes.json');
const API = 'https://api3.geo.admin.ch/rest/services';
const MIN_AREA = 0.5e6;
const MAX_POINTS = 30;

async function getJson(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'wochenend-planer-lakes' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 1000 * i));
    }
  }
}

const ringArea = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a) / 2;
};
const polygons = (g) => (g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []);
const area = (g) => polygons(g).reduce((s, p) => s + ringArea(p[0]) - p.slice(1).reduce((h, r) => h + ringArea(r), 0), 0);
const bbox = (g) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of polygons(g)) for (const [e, n] of p[0]) (b[0] = Math.min(b[0], e)), (b[1] = Math.min(b[1], n)), (b[2] = Math.max(b[2], e)), (b[3] = Math.max(b[3], n));
  return b;
};
const inRing = (e, n, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > n !== yj > n && e < ((xj - xi) * (n - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const onWater = (e, n, g) => polygons(g).some((p) => inRing(e, n, p[0]) && !p.slice(1).some((h) => inRing(e, n, h)));

/** Grid points on the water, at most MAX_POINTS (coarser grid for big lakes). */
function waterPoints(g, a) {
  const [e0, n0, e1, n1] = bbox(g);
  for (let step = Math.max(200, Math.sqrt(a) / 5); ; step *= 1.25) {
    const pts = [];
    for (let e = e0 + step / 2; e < e1; e += step) for (let n = n0 + step / 2; n < n1; n += step) if (onWater(e, n, g)) pts.push([Math.round(e / 10) * 10, Math.round(n / 10) * 10]);
    if (pts.length <= MAX_POINTS || step > 20000) return pts;
  }
}

/** One name per lake, as a German speaker would say it: Walensee, Genfersee, Lago Maggiore, Silsersee. */
function pickName(features) {
  const p = features.map((f) => f.properties);
  const de = p.filter((x) => x.sprachcode.startsWith('Hochdeutsch'));
  const deOfficial = de.find((x) => x.status === 'offiziell' || x.status === 'ueblich');
  if (deOfficial) return deOfficial.name;
  const official = p.filter((x) => x.status === 'offiziell');
  if (de[0] && official.some((x) => x.sprachcode.startsWith('Franz'))) return de[0].name;
  const best = official.find((x) => /^(Lago|Lac|Lai|Lej|Lägh|Stausee)\b/.test(x.name)) ?? official[0] ?? p[0];
  return best.name;
}

const q = new URLSearchParams({ layer: 'ch.swisstopo.swissnames3d', searchText: 'See', searchField: 'objektart', contains: 'false', returnGeometry: 'true', geometryFormat: 'geojson', sr: '2056' });
const found = (await getJson(`${API}/api/MapServer/find?${q}`)).results.filter((f) => f.properties?.objektart === 'See');
console.log(`${found.length} names of lakes`);

// The same water carries a name per language (and sometimes per version): group by extent and area.
const groups = [];
for (const f of found) {
  const a = area(f.geometry);
  if (a < MIN_AREA) continue;
  const b = bbox(f.geometry);
  const g = groups.find((x) => Math.abs(x.a - a) / a < 0.02 && Math.abs(x.b[0] - b[0]) < 500 && Math.abs(x.b[1] - b[1]) < 500 && Math.abs(x.b[2] - b[2]) < 500 && Math.abs(x.b[3] - b[3]) < 500);
  if (g) {
    g.features.push(f);
    if (a > g.a) Object.assign(g, { a, b, geometry: f.geometry });
  } else groups.push({ a, b, geometry: f.geometry, features: [f] });
}

const lakes = [];
for (const g of groups.sort((x, y) => y.a - x.a)) {
  const pts = waterPoints(g.geometry, g.a);
  if (!pts.length) continue;
  const name = pickName(g.features);
  // Only names that read as «der … See» («Aussicht auf den …»); e.g. «Alte Aare» is a river arm.
  if (!/see$|^(Lago|Lac|Lai|Lej|Lägh|Stausee) /i.test(name)) continue;
  const [e, n] = pts[Math.floor(pts.length / 2)];
  const h = await getJson(`${API}/height?easting=${e}&northing=${n}&sr=2056`);
  lakes.push({ name, areaKm2: Math.round(g.a / 1e4) / 100, level: Math.round(Number(h.height)), pts });
}
writeFileSync(OUT, JSON.stringify({ format: 1, generatedAt: new Date().toISOString().slice(0, 10), attribution: '© swisstopo (swissNAMES3D, swissALTI3D)', lakes }) + '\n');
console.log(`${lakes.length} lakes → ${OUT}`);
console.log(lakes.map((l) => `${l.name} ${l.areaKm2} km² ${l.level} m · ${l.pts.length}`).join('\n'));
