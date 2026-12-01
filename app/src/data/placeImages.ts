// Small picture per place, from free sources without key, in this order:
//  1. Wikipedia article near the destination whose title matches the place (de/fr/it by region, en)
//  2. Wikidata item near the destination whose name matches, with its image (mountains, lakes …)
//  3. Wikimedia Commons photo near the destination with the place in its title
//  4. Wikimedia Commons landscape photo very close to the destination («Foto in der Nähe»)
// Author and licence come with it (CC licences require attribution). Cached on the device.
// Sent to Wikimedia: only the coordinates of the destination (public places), never your position.

import type { Candidate } from '../engine/types';
import type { PlannerDB } from './db';

export interface PlaceImage {
  url: string;
  title: string;
  pageUrl: string;
  file: string;
  artist?: string;
  license?: string;
  descriptionUrl?: string;
  /** Where the picture was found (credit wording). */
  source?: 'wikipedia' | 'wikidata' | 'commons';
  /** A photo taken near the place, not of the place by name. */
  near?: boolean;
}

export interface ImageCacheRow {
  id: string;
  fetchedAt: string;
  image?: PlaceImage;
  /** Version of the lookup: «no picture» from an older, narrower lookup is checked again. */
  v?: number;
}

const TTL_DAYS = 30;
/** Version 3: pictures in a size that is sharp on a phone (older ones were 320 px wide). */
export const IMAGE_LOOKUP_VERSION = 3;
/**
 * Width of the pictures: the card picture is about 360 CSS px wide, on an iPhone 3× that is ~1080 device
 * px. 960 is one of Wikimedia's standard thumbnail sizes (served from cache, fast).
 */
export const IMAGE_WIDTH = 960;
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const wikiApi = (lang: string) => `https://${lang}.wikipedia.org/w/api.php`;
// Words that say nothing about the place
const GENERIC = new Set(['trail', 'schneeschuhtrail', 'schneeschuh', 'rundweg', 'rundtour', 'skigebiet', 'gipfel', 'route', 'davos', 'klosters', 'arosa', 'lenzerheide', 'grindelwald']);
/** Commons photos that are not a view of the place. */
const NOT_A_VIEW =
  /aerial|luftbild|swisstopo|orthophoto|karte|\bmap\b|\bplan\b|wappen|coat of arms|logo|\bsign\b|schild|tafel|panneau|kirche|kapelle|church|chapel|[ée]glise|chiesa|kloster|interior|innen|hotel|restaurant|bahnhof|station|haus\b|house|flower|blume|blüte|insect|insekt|käfer|schmetterling|butterfly|beetle|\bbird\b|vogel|orchid|phyteuma|portrait|selfie|flug|flight|airplane|aircraft|cockpit|\.svg|\.png|\.tif/i;

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Names to look for: the main part of the entry name and its distinctive words. */
export function nameKeys(name: string): string[] {
  const main = name.split(/ [–-] |\(|\//)[0] ?? name;
  const full = normalize(main);
  const words = full.split(' ').filter((w) => w.length >= 5 && !GENERIC.has(w));
  return [...new Set([full, ...words].filter(Boolean))];
}

/** 3 exact name, 2 exact key, 1 key as a word or word start («Furggelen» → «Furggelenstock»), 0 none. */
export function nameRank(title: string, name: string): number {
  const keys = nameKeys(name);
  const t = normalize(title);
  if (keys[0] && t === keys[0]) return 3;
  if (keys.some((k) => t === k)) return 2;
  const words = t.split(' ');
  if (keys.some((k) => k.length >= 5 && (t.startsWith(`${k} `) || t.endsWith(` ${k}`) || t.includes(` ${k} `)))) return 1;
  if (keys.some((k) => !k.includes(' ') && k.length >= 6 && words.some((w) => w.startsWith(k)))) return 1;
  return 0;
}

interface WikiPage {
  title: string;
  pageimage?: string;
  thumbnail?: { source: string };
  index?: number;
}

/** Best page whose title matches the place name and has a photo (jpg/webp), or undefined. */
export function pickPage(pages: readonly WikiPage[], name: string): WikiPage | undefined {
  const photo = (p: WikiPage) => !!p.thumbnail?.source && /\.(jpe?g|webp)$/i.test(p.pageimage ?? '');
  return pages
    .filter(photo)
    .map((p) => ({ p, r: nameRank(p.title, name) }))
    .filter((x) => x.r > 0)
    .sort((a, b) => b.r - a.r || (a.p.index ?? 99) - (b.p.index ?? 99))[0]?.p;
}

/** Article languages by region: French in the west, Italian in the south, German else; English last. */
export function languagesFor(p: { lat: number; lon: number }): string[] {
  const first = p.lon < 7.3 && p.lat < 47.1 ? 'fr' : p.lat < 46.55 && p.lon > 8.35 && p.lon < 9.3 ? 'it' : 'de';
  return [...new Set([first, first === 'de' ? 'fr' : 'de', 'en'])];
}

const stripHtml = (s: string | undefined) =>
  s
    ?.replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

type Fetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const HEADERS = { 'Api-User-Agent': 'Wochenend-Planer PWA' };

async function getJson(fetchFn: Fetch, url: string): Promise<unknown> {
  const r = await fetchFn(url, { headers: HEADERS });
  if (!r.ok) return undefined;
  try {
    return await r.json();
  } catch {
    return undefined;
  }
}

interface FileInfo {
  title: string;
  thumb?: string;
  width?: number;
  height?: number;
  mime?: string;
  descriptionUrl?: string;
  artist?: string;
  license?: string;
}

/** Thumbnail, size, author and licence of Commons files. */
async function fileInfos(fetchFn: Fetch, api: string, titles: readonly string[]): Promise<FileInfo[]> {
  if (!titles.length) return [];
  const q = new URLSearchParams({ action: 'query', titles: titles.join('|'), prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(IMAGE_WIDTH), format: 'json', origin: '*' });
  const j = (await getJson(fetchFn, `${api}?${q}`)) as {
    query?: {
      pages?: Record<
        string,
        { title?: string; imageinfo?: { thumburl?: string; width?: number; height?: number; mime?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] }
      >;
    };
  };
  return Object.values(j?.query?.pages ?? {}).map((p) => {
    const i = p.imageinfo?.[0];
    const artist = stripHtml(i?.extmetadata?.Artist?.value);
    const license = stripHtml(i?.extmetadata?.LicenseShortName?.value);
    return {
      title: p.title ?? '',
      ...(i?.thumburl ? { thumb: i.thumburl } : {}),
      ...(i?.width ? { width: i.width } : {}),
      ...(i?.height ? { height: i.height } : {}),
      ...(i?.mime ? { mime: i.mime } : {}),
      ...(i?.descriptionurl ? { descriptionUrl: i.descriptionurl } : {}),
      ...(artist ? { artist } : {}),
      ...(license ? { license } : {}),
    };
  });
}

const fileName = (title: string) => title.replace(/^(File|Datei|Fichier|Immagine):/i, '');

// --- 1. Wikipedia -------------------------------------------------------------------------------

async function fromWikipedia(c: Pick<Candidate, 'name' | 'summit'>, lang: string, fetchFn: Fetch): Promise<PlaceImage | undefined> {
  const q = new URLSearchParams({
    action: 'query',
    generator: 'geosearch',
    ggscoord: `${c.summit.lat}|${c.summit.lon}`,
    ggsradius: '5000',
    ggslimit: '20',
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: String(IMAGE_WIDTH),
    format: 'json',
    origin: '*',
  });
  const j = (await getJson(fetchFn, `${wikiApi(lang)}?${q}`)) as { query?: { pages?: Record<string, WikiPage> } };
  const page = pickPage(Object.values(j?.query?.pages ?? {}), c.name);
  if (!page?.pageimage || !page.thumbnail) return undefined;
  const image: PlaceImage = {
    url: page.thumbnail.source,
    title: page.title,
    pageUrl: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    file: page.pageimage,
    source: 'wikipedia',
  };
  try {
    const [info] = await fileInfos(fetchFn, wikiApi(lang), [`File:${page.pageimage}`]);
    return withCredits(image, info);
  } catch {
    return image;
  }
}

function withCredits(image: PlaceImage, info: FileInfo | undefined): PlaceImage {
  if (!info) return image;
  return {
    ...image,
    ...(info.artist ? { artist: info.artist } : {}),
    ...(info.license ? { license: info.license } : {}),
    ...(info.descriptionUrl ? { descriptionUrl: info.descriptionUrl } : {}),
  };
}

// --- 2. Wikidata ----------------------------------------------------------------------------------

async function fromWikidata(c: Pick<Candidate, 'name' | 'summit'>, fetchFn: Fetch): Promise<PlaceImage | undefined> {
  const g = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${c.summit.lat}|${c.summit.lon}`, gsradius: '3000', gslimit: '40', format: 'json', origin: '*' });
  const near = (await getJson(fetchFn, `${WIKIDATA}?${g}`)) as { query?: { geosearch?: { title?: string }[] } };
  const ids = (near?.query?.geosearch ?? []).map((x) => x.title).filter((t): t is string => !!t && /^Q\d+$/.test(t));
  if (!ids.length) return undefined;
  const l = new URLSearchParams({ action: 'wbgetentities', ids: ids.slice(0, 50).join('|'), props: 'labels', languages: 'de|fr|it|en', format: 'json', origin: '*' });
  const labels = (await getJson(fetchFn, `${WIKIDATA}?${l}`)) as { entities?: Record<string, { id: string; labels?: Record<string, { value: string }> }> };
  const ranked = Object.values(labels?.entities ?? {})
    .map((e) => {
      const names = Object.values(e.labels ?? {}).map((x) => x.value);
      const best = names.map((n) => ({ n, r: nameRank(n, c.name) })).sort((a, b) => b.r - a.r)[0];
      return { id: e.id, label: best?.n ?? e.id, r: best?.r ?? 0, order: ids.indexOf(e.id) };
    })
    .filter((x) => x.r > 0)
    .sort((a, b) => b.r - a.r || a.order - b.order)
    .slice(0, 3);
  if (!ranked.length) return undefined;
  const cl = new URLSearchParams({ action: 'wbgetentities', ids: ranked.map((x) => x.id).join('|'), props: 'claims', format: 'json', origin: '*' });
  const claims = (await getJson(fetchFn, `${WIKIDATA}?${cl}`)) as {
    entities?: Record<string, { claims?: { P18?: { mainsnak?: { datavalue?: { value?: string } } }[] } }>;
  };
  for (const x of ranked) {
    const file = claims?.entities?.[x.id]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!file || !/\.(jpe?g|webp)$/i.test(file)) continue;
    const [info] = await fileInfos(fetchFn, COMMONS, [`File:${file}`]);
    if (!info?.thumb) continue;
    return withCredits(
      { url: info.thumb, title: x.label, pageUrl: `https://www.wikidata.org/wiki/${x.id}`, file, source: 'wikidata' },
      info,
    );
  }
  return undefined;
}

// --- 3./4. Commons --------------------------------------------------------------------------------

/** Commons photo: with the place in its title (within 3 km), else a landscape view within 700 m. */
async function fromCommons(c: Pick<Candidate, 'name' | 'summit'>, fetchFn: Fetch): Promise<PlaceImage | undefined> {
  const g = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${c.summit.lat}|${c.summit.lon}`, gsradius: '3000', gslimit: '50', gsnamespace: '6', format: 'json', origin: '*' });
  const j = (await getJson(fetchFn, `${COMMONS}?${g}`)) as { query?: { geosearch?: { title?: string; dist?: number }[] } };
  const files = (j?.query?.geosearch ?? [])
    .filter((f): f is { title: string; dist: number } => !!f.title && typeof f.dist === 'number')
    .filter((f) => /\.(jpe?g|webp)$/i.test(f.title) && !NOT_A_VIEW.test(f.title));
  const named = files.filter((f) => nameRank(fileName(f.title).replace(/\.[a-z]+$/i, ''), c.name) > 0).slice(0, 4);
  const close = files.filter((f) => f.dist <= 700 && !named.includes(f)).slice(0, 6);
  const infos = await fileInfos(fetchFn, COMMONS, [...named, ...close].map((f) => f.title));
  const byTitle = new Map(infos.map((i) => [i.title, i]));
  const ok = (i: FileInfo | undefined) => !!i?.thumb && (!i.mime || i.mime === 'image/jpeg' || i.mime === 'image/webp');
  for (const f of named) {
    const i = byTitle.get(f.title);
    if (ok(i)) return withCredits({ url: i!.thumb!, title: c.name, pageUrl: i!.descriptionUrl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(f.title)}`, file: fileName(f.title), source: 'commons' }, i);
  }
  for (const f of close) {
    const i = byTitle.get(f.title);
    // a view: landscape format, reasonably large
    if (ok(i) && (i!.width ?? 0) >= 1200 && (i!.width ?? 0) >= (i!.height ?? 0) * 1.2) {
      return withCredits(
        { url: i!.thumb!, title: c.name, pageUrl: i!.descriptionUrl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(f.title)}`, file: fileName(f.title), source: 'commons', near: true },
        i,
      );
    }
  }
  return undefined;
}

/**
 * First picture found in the order above; undefined if no source has one. Throws if requests failed
 * (offline) and nothing was found, so that «no picture» is not stored by mistake.
 */
export async function fetchPlaceImage(c: Pick<Candidate, 'name' | 'summit'>, fetchFn: Fetch = (u, i) => fetch(u, i)): Promise<PlaceImage | undefined> {
  let failed = false;
  // A network error or an error answer (e.g. 429 «too many requests») means «not known», not «no picture».
  const guarded: Fetch = async (u, i) => {
    try {
      const r = await fetchFn(u, i);
      if (!r.ok) failed = true;
      return r;
    } catch (e) {
      failed = true;
      throw e;
    }
  };
  for (const lang of languagesFor(c.summit)) {
    const img = await fromWikipedia(c, lang, guarded).catch(() => undefined);
    if (img) return img;
  }
  const img = (await fromWikidata(c, guarded).catch(() => undefined)) ?? (await fromCommons(c, guarded).catch(() => undefined));
  if (!img && failed) throw new Error('Bilderquellen nicht erreichbar');
  return img;
}

/** Lookups run one after the other: several cards at once would exceed the Wikimedia rate limits. */
let queue: Promise<unknown> = Promise.resolve();
function queued<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

/** Cached lookup (also caches «no picture»). Offline or on errors: undefined, not cached. */
export async function placeImage(db: PlannerDB, c: Candidate, now: Date = new Date(), fetchFn?: Fetch): Promise<PlaceImage | undefined> {
  const hit = await db.imageCache.get(c.id);
  const fresh = hit && now.getTime() - Date.parse(hit.fetchedAt) < TTL_DAYS * 86400000;
  // Entries of an older lookup (narrower search, smaller pictures) are looked up again; offline they stay.
  if (hit && fresh && hit.v === IMAGE_LOOKUP_VERSION) return hit.image;
  try {
    // A new lookup that finds nothing (e.g. rate limit) keeps the picture found before.
    const image = (await queued(() => fetchPlaceImage(c, fetchFn))) ?? hit?.image;
    await db.imageCache.put({ id: c.id, fetchedAt: now.toISOString(), v: IMAGE_LOOKUP_VERSION, ...(image ? { image } : {}) });
    return image;
  } catch {
    return hit?.image;
  }
}
