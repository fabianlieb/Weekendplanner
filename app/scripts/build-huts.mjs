// Builds public/catalog/huts.json: huts from swisstopo «Unterkünfte Winter» with the catalogue routes
// that lead to them (approach) and start there (tour), for two-day plans with a night in the hut.
// Run after build-catalog.mjs: node scripts/build-huts.mjs   (Node 24, no dependencies)
// Data: © swisstopo / SAC (Unterkünfte Winter, Skitouren, Schneeschuhrouten), open data (OGD).
// The app composes the two-day entries from these route ids (see src/data/huts.ts).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROUTES = join(HERE, '..', 'public', 'catalog', 'routes.json');
const OUT = join(HERE, '..', 'public', 'catalog', 'huts.json');
const API = 'https://api3.geo.admin.ch/rest/services';
const LAYER = 'ch.swisstopo.unterkuenfte-winter';
const BBOX = [2480000, 1070000, 2840000, 1300000];
const PAGE = 200;
/** A route ends (approach) or starts (tour) at the hut if that end is this close, m. */
const NEAR_M = 600;

async function getJson(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'wochenend-planer-huts' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 1000 * i));
    }
  }
}

/** All huts; a full tile is split into four (the identify service returns at most PAGE). */
async function allHuts() {
  const out = new Map();
  const visit = async (box) => {
    const q = new URLSearchParams({ geometryType: 'esriGeometryEnvelope', geometry: box.join(','), imageDisplay: '1000,1000,96', mapExtent: box.join(','), tolerance: '0', layers: `all:${LAYER}`, returnGeometry: 'true', geometryFormat: 'geojson', sr: '2056', lang: 'de', limit: String(PAGE) });
    const results = (await getJson(`${API}/api/MapServer/identify?${q}`)).results ?? [];
    const [x0, y0, x1, y1] = box;
    if (results.length >= PAGE && x1 - x0 > 1000) {
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      for (const b of [
        [x0, y0, mx, my],
        [mx, y0, x1, my],
        [x0, my, mx, y1],
        [mx, my, x1, y1],
      ])
        await visit(b);
      return;
    }
    for (const f of results) if (f.geometry?.type === 'Point' && f.properties?.name) out.set(String(f.id ?? f.featureId), f);
  };
  const [X0, Y0, X1, Y1] = BBOX;
  const dx = (X1 - X0) / 4;
  const dy = (Y1 - Y0) / 3;
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) await visit([X0 + i * dx, Y0 + k * dy, X0 + (i + 1) * dx, Y0 + (k + 1) * dy]);
  return [...out.values()];
}

/** WGS84 → LV95 (swisstopo approximate formulas). */
function lv95({ lat, lon }) {
  const phi = (lat * 3600 - 169028.66) / 10000;
  const lam = (lon * 3600 - 26782.5) / 10000;
  return [
    2600072.37 + 211455.93 * lam - 10938.51 * lam * phi - 0.36 * lam * phi * phi - 44.54 * lam ** 3,
    1200147.07 + 308807.95 * phi + 3745.25 * lam * lam + 76.63 * phi * phi - 194.56 * lam * lam * phi + 119.79 * phi ** 3,
  ];
}
function wgs84(e, n) {
  const y = (e - 2600000) / 1e6;
  const x = (n - 1200000) / 1e6;
  const lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
  const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x * x * x;
  return { lat: Math.round(((lat * 100) / 36) * 1e5) / 1e5, lon: Math.round(((lon * 100) / 36) * 1e5) / 1e5 };
}

/** Fine grade order: SAC ski scale with -/+ (L … EX), snowshoe WT1–WT6. Unknown = hard. */
export function gradeValue(grade) {
  const g = String(grade ?? '').trim().toUpperCase();
  const wt = g.match(/^WT(\d)([+-])?/);
  if (wt) return Number(wt[1]) * 3 + (wt[2] === '-' ? -1 : wt[2] === '+' ? 1 : 0);
  const m = g.match(/^(EX|AS|SS|ZS|WS|S|L)([+-])?/);
  if (!m) return 99;
  return ['L', 'WS', 'ZS', 'S', 'SS', 'AS', 'EX'].indexOf(m[1]) * 3 + (m[2] === '-' ? -1 : m[2] === '+' ? 1 : 0);
}

/** «Lidernenhütte SAC» → «lidernenhütte»; «Chamanna da Grialetsch CAS» → «chamanna da grialetsch». */
const stem = (name) =>
  name
    .replace(/\s+(SAC|CAS|SAC\/CAS|AACZ|AACB|CAF|DAV|ÖAV)$/i, '')
    .replace(/[()]/g, '')
    .trim()
    .toLowerCase();
const target = (routeName) => routeName.split(' – ')[0].trim();
const way = (routeName) => routeName.split(' – ').slice(1).join(' – ').toLowerCase();

const routes = JSON.parse(readFileSync(ROUTES, 'utf8')).entries.filter((e) => e.source === 'swisstopo/SAC' && (e.kind === 'ski_tour' || e.kind === 'snowshoe_trail'));
const huts = await allHuts();
console.log(`${huts.length} Unterkünfte, ${routes.length} SAC-Routen`);

const easiestFirst = (a, b) => gradeValue(a.difficulty) - gradeValue(b.difficulty) || a.durationHours - b.durationHours;
const out = [];
for (const h of huts) {
  const [e, n] = h.geometry.coordinates;
  const p = h.properties;
  const s = stem(p.name);
  if (s.length < 4) continue;
  const dist = (pt) => {
    const [x, y] = lv95(pt);
    return Math.hypot(x - e, y - n);
  };
  const entry = { id: String(h.id ?? h.featureId), name: p.name, ...wgs84(e, n), ...(p.url_sac_de ? { link: p.url_sac_de } : {}) };
  let elevation;
  for (const kind of ['ski_tour', 'snowshoe_trail']) {
    const own = routes.filter((r) => r.kind === kind);
    // Approach: the route's destination is this hut and its top end lies at the hut.
    const approaches = own.filter((r) => stem(target(r.name)) === s && dist(r.summit) < NEAR_M && (r.elevationGain ?? 0) >= 150).sort(easiestFirst);
    if (!approaches.length) continue;
    // Tour: starts at this hut («Von der Lidernenhütte SAC») and leads elsewhere.
    const tours = own
      .filter((r) => stem(target(r.name)) !== s && way(r.name).includes(s) && /^(von|vom|ab|via)\b/.test(way(r.name)) && Math.min(dist(r.valley), dist(r.summit)) < NEAR_M && dist(r.summit) >= NEAR_M)
      .sort((a, b) => gradeValue(a.difficulty) - gradeValue(b.difficulty) || Math.abs((a.elevationGain ?? 0) - 600) - Math.abs((b.elevationGain ?? 0) - 600));
    elevation ??= approaches[0].summit.elevation;
    entry[kind === 'ski_tour' ? 'ski' : 'snowshoe'] = { approach: approaches[0].id, ...(tours[0] ? { tour: tours[0].id } : {}) };
  }
  if (!entry.ski && !entry.snowshoe) continue;
  out.push({ ...entry, elevation });
}
out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));

// Safety net for the automatic monthly update: much fewer huts means an incomplete download.
if (existsSync(OUT)) {
  const old = JSON.parse(readFileSync(OUT, 'utf8')).huts?.length ?? 0;
  if (out.length < old * 0.9) {
    console.error(`Nur ${out.length} statt bisher ${old} Hütten – Download vermutlich unvollständig, alte Liste bleibt.`);
    process.exit(1);
  }
}
writeFileSync(OUT, JSON.stringify({ format: 'wochenend-planer-huts', version: 1, generatedAt: new Date().toISOString().slice(0, 10), attribution: 'Hütten und Routen: © swisstopo / SAC', huts: out }));
const ski = out.filter((h) => h.ski).length;
const withTour = out.filter((h) => h.ski?.tour || h.snowshoe?.tour).length;
console.log(`${out.length} Hütten → ${OUT} (Skitour ${ski}, Schneeschuh ${out.filter((h) => h.snowshoe).length}, mit Tour ab Hütte ${withTour})`);
