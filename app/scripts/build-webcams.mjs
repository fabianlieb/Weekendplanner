// Builds public/catalog/webcams.json: webcams in Switzerland from OpenStreetMap (tags «contact:webcam»
// and similar) that still answer. The app only links to them, it never loads or shows the pictures.
// Run: node scripts/build-webcams.mjs [--from answer.json]   (Node 24, no dependencies)
// --from: a saved Overpass answer instead of asking the (often busy) public servers.
// Data: © OpenStreetMap contributors, ODbL.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'catalog', 'webcams.json');
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const QUERY = `[out:json][timeout:60];area["ISO3166-1"="CH"][admin_level=2]->.ch;
(nwr["contact:webcam"](area.ch);nwr["url:webcam"](area.ch);nwr["website:webcam"](area.ch););out center tags;`;
/** Not a view of the mountains: airport, building sites, wind stations, photo pages, plain addresses. */
const SKIP_HOST = /flughafen-zuerich|yellow\.camera|bau-cam|flickr|pioupiou|holfuy|officeco|gga-pratteln|gymneufeld|campus-biel|cffimmobilier|wdkamera|sg-dittingen|briod|^[\d.]+$/;
/** Fewer than this: something is wrong with the source, keep the old file. */
const MIN = 80;

async function overpass() {
  const from = process.argv.indexOf('--from');
  if (from > 0) return JSON.parse(readFileSync(process.argv[from + 1], 'utf8')).elements;
  for (const [i, url] of [...OVERPASS, ...OVERPASS, ...OVERPASS].entries()) {
    // Second and third round: give the servers a moment.
    if (i > 0 && i % OVERPASS.length === 0) await new Promise((res) => setTimeout(res, 20_000));
    try {
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: QUERY }), headers: { 'User-Agent': 'wochenend-planer-webcams' }, signal: AbortSignal.timeout(90_000) });
      const elements = r.ok ? (await r.json()).elements : undefined;
      if (elements?.length) return elements;
    } catch {
      // next server
    }
  }
  throw new Error('Overpass nicht erreichbar');
}

/** Certainly gone: page missing, host unknown, broken certificate. Anything else may be temporary. */
const GONE_CODE = /ENOTFOUND|ECONNREFUSED|CERT|SIGNATURE/;

/** 'ok', 'gone' or 'busy' (too many requests, server trouble, timeout). */
async function check(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (wochenend-planer-webcams)' }, signal: AbortSignal.timeout(8_000) });
    await r.body?.cancel();
    if (r.ok) return 'ok';
    return r.status === 404 || r.status === 410 ? 'gone' : 'busy';
  } catch (e) {
    return GONE_CODE.test(e?.cause?.code ?? '') ? 'gone' : 'busy';
  }
}

/** Status of all links, a few at a time (many are on the same server). */
async function checkAll(urls) {
  const status = new Map();
  const queue = [...urls];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let u = queue.shift(); u; u = queue.shift()) status.set(u, await check(u));
    }),
  );
  return status;
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Name tag (without «Blick nach …»), else the part of a panorama address that names the place («pilatus.roundshot.com»), else the site. */
function nameOf(tags, url) {
  const raw = (tags.name ?? '').replace(/\s*round ?shot$/i, '').replace(/^(Panorama-)?Webcams?\s+(Station\s+|Hotel\s+)?|^Wetterkamera\s+/i, '').trim();
  if (raw && !/web ?cam/i.test(raw)) return capital(raw.split(/\s+-\s+|\s+\/\s+Blick/)[0].trim());
  const host = url.hostname.replace(/^www\./, '');
  const sub = /^([a-z0-9-]+)\.(?:roundshot|panomax)\.com$/.exec(host)?.[1];
  const part = url.pathname.split('/').filter((p) => /^[a-z][a-z0-9-]+$/i.test(p) && !/^(webcam|cams|live|full|de|en|fr)$/i.test(p))[0];
  if (sub && sub !== 'backend') return part ? (part.length > 5 || sub === 'zbag' ? capital(part.replace(/-/g, ' ')) : `${capital(sub)}, ${capital(part)}`) : capital(sub);
  return host === 'backend.roundshot.com' ? 'Panoramakamera' : host;
}

try {
  const seen = new Set();
  const list = [];
  for (const e of await overpass()) {
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    let url;
    try {
      url = new URL((e.tags['contact:webcam'] ?? e.tags['url:webcam'] ?? e.tags['website:webcam'] ?? '').split(';')[0].trim());
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || SKIP_HOST.test(url.hostname) || typeof lat !== 'number') continue;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    list.push({ n: nameOf(e.tags, url), lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)), u: url.href });
  }
  // A server that is only busy keeps its links: a rate limit must not empty the list.
  const status = await checkAll(list.map((w) => w.u));
  const ok = list.filter((w) => status.get(w.u) !== 'gone');
  const busy = ok.filter((w) => status.get(w.u) === 'busy');
  if (ok.length < MIN) throw new Error(`nur ${ok.length} Webcams`);
  ok.sort((a, b) => a.lon - b.lon || a.lat - b.lat);
  writeFileSync(OUT, `{"format":"wochenend-planer-webcams","generatedAt":"${new Date().toISOString().slice(0, 10)}","attribution":"© OpenStreetMap-Mitwirkende (ODbL)","webcams":[\n${ok.map((w) => JSON.stringify(w)).join(',\n')}\n]}\n`);
  console.log(`${ok.length} Webcams (von ${list.length}, ${busy.length} ohne klare Antwort behalten) → ${OUT}`);
  for (const w of busy) console.log(`  ohne klare Antwort: ${w.u}`);
} catch (e) {
  console.warn(`Webcams nicht aktualisiert: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
}
