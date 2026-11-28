// Short share links (#s=…): a compact array format instead of the full plan object, labels rebuilt
// from the same texts on opening, packing items as numbers, and compressed (deflate) where the
// browser can. Old links (#p=…, see share.ts) keep working.

import {
  BULLETIN_HINT,
  GRM_HINT,
  NOT_AVALANCHE_LABEL,
  RISK_GROUP_NOTE,
  RISK_UNKNOWN,
  SIGNPOSTED_LABEL,
  dangerLabel,
  grmLabel,
  riskLabel,
  slfDangerLabel,
} from '../engine/texts';
import type { AvalancheProblemInfo, DangerLevel, RiskColor, RiskInfo, ScheduleItem } from '../engine/types';
import type { SharedPlan } from './share';

/** Packing items as numbers. Append only – the position is part of old links. */
export const PACK_WORDS = [
  'LVS',
  'Sonde',
  'Schaufel',
  'Tourenski und Stöcke',
  'Felle',
  'Harscheisen',
  'Helm',
  'Sonnenbrille und Skibrille',
  'Ersatzhandschuhe',
  'Warme Jacke',
  'Schneeschuhe',
  'Stöcke',
  'Wanderschuhe',
  'Gamaschen',
  'Sonnenbrille',
  'Ski und Stöcke',
  'Skischuhe',
  'Skibrille',
  'Handschuhe',
  'Skipass oder Zahlungsmittel',
  'Kamera',
  'Objektive',
  'Stativ',
  'Ersatzakkus',
  'Speicherkarten',
  'Warme Kleidung',
  'Handwärmer',
  'Handy geladen',
  'Erste-Hilfe-Set',
  'Rettungsdecke',
  'Sonnencreme',
  'Thermosflasche',
  'Proviant',
  'Stirnlampe',
  'Ersatzakku',
  'Karte oder GPX auf dem Handy',
  'Hüttenschlafsack',
  'Bargeld oder Twint für die Hütte',
  'Ersatzwäsche',
  'Ohrstöpsel',
] as const;

const ASPECTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Catalogue layers as numbers (append only). */
const LAYERS = ['ch.swisstopo-karto.skitouren', 'ch.swisstopo-karto.schneeschuhrouten', 'ch.astra.schneeschuhwanderwege'];
const COLOR_CODE: Record<RiskColor, string> = { green: 'g', orange: 'o', red: 'r' };
const CODE_COLOR: Record<string, RiskColor> = { g: 'green', o: 'orange', r: 'red' };

type Num = number;
interface CompactRisk {
  a: 0 | 1;
  c?: string;
  sg?: 1;
  src?: 'g' | 'm';
  dl?: Num;
  f?: string;
  gn?: string;
  bn?: string;
  /** [level, subdivision «-»/«+»/«», region, validTo, validForPlan, problems, tour] */
  s?: [Num, string, string, string, 0 | 1, [string, Num, Num | null, Num | null][], [Num, Num] | null];
  /** GRM point [x, slope, area, colour] */
  g?: [Num, Num, Num, string];
}

function riskToCompact(r: RiskInfo): CompactRisk {
  const out: CompactRisk = { a: r.applies ? 1 : 0 };
  if (r.color) out.c = COLOR_CODE[r.color];
  if (r.signposted) out.sg = 1;
  if (r.source) out.src = r.source === 'grm' ? 'g' : 'm';
  if (r.dangerLevel) out.dl = r.dangerLevel;
  if (r.freshnessNote) out.f = r.freshnessNote;
  if (r.grmNote) out.gn = r.grmNote;
  if (r.bothNote) out.bn = r.bothNote;
  if (r.slf) {
    out.s = [
      r.slf.level,
      r.slf.subdivision === 'minus' ? '-' : r.slf.subdivision === 'plus' ? '+' : '',
      r.slf.regionName,
      r.slf.validTo,
      r.slf.validForPlan ? 1 : 0,
      (r.slf.problems ?? []).map((p) => [
        p.type,
        p.aspects.reduce((m, a) => (ASPECTS.includes(a) ? m | (1 << ASPECTS.indexOf(a)) : m), 0),
        p.lower ?? null,
        p.upper ?? null,
      ]),
      r.slf.tour ? [r.slf.tour.low, r.slf.tour.high] : null,
    ];
  }
  if (r.grm) out.g = [Math.round(r.grm.x * 100) / 100, Math.round(r.grm.slopeDeg * 10) / 10, r.grm.area, COLOR_CODE[r.grm.color]];
  return out;
}

/** Rebuilds the full risk info with the app's own wording (colour, level, bulletin hint always). */
function riskFromCompact(c: CompactRisk): RiskInfo {
  const applies = c.a === 1;
  const color = c.c ? CODE_COLOR[c.c] : undefined;
  const isGrm = c.src === 'g';
  const slf = c.s;
  const sub = slf ? (slf[1] === '-' ? 'minus' : slf[1] === '+' ? 'plus' : undefined) : undefined;
  return {
    applies,
    signposted: c.sg === 1,
    ...(color ? { color } : {}),
    ...(c.dl ? { dangerLevel: c.dl as DangerLevel } : {}),
    ...(c.src ? { source: isGrm ? 'grm' : 'manual' } : {}),
    label: !applies ? NOT_AVALANCHE_LABEL : color ? (isGrm ? grmLabel(color) : riskLabel(color)) : c.sg ? SIGNPOSTED_LABEL : RISK_UNKNOWN,
    dangerLabel: !applies ? '' : slf ? slfDangerLabel(slf[0] as DangerLevel, sub, slf[2], slf[4] === 1) : dangerLabel(c.dl as DangerLevel | undefined),
    bulletinHint: !applies ? '' : isGrm ? `${GRM_HINT} ${BULLETIN_HINT}` : BULLETIN_HINT,
    ...(color === 'red' ? { groupNote: RISK_GROUP_NOTE } : {}),
    freshnessNote: c.f ?? '',
    ...(c.gn ? { grmNote: c.gn } : {}),
    ...(c.bn ? { bothNote: c.bn } : {}),
    ...(slf
      ? {
          slf: {
            level: slf[0] as DangerLevel,
            ...(sub ? { subdivision: sub } : {}),
            regionName: slf[2],
            validTo: slf[3],
            validForPlan: slf[4] === 1,
            problems: slf[5].map(
              ([type, mask, lo, up]): AvalancheProblemInfo => ({
                type,
                aspects: ASPECTS.filter((_, i) => mask & (1 << i)),
                ...(lo !== null ? { lower: lo } : {}),
                ...(up !== null ? { upper: up } : {}),
              }),
            ),
            ...(slf[6] ? { tour: { low: slf[6][0], high: slf[6][1] } } : {}),
          },
        }
      : {}),
    ...(c.g ? { grm: { x: c.g[0], slopeDeg: c.g[1], area: c.g[2] as 0 | 1 | 2, color: CODE_COLOR[c.g[3]] ?? 'orange' } } : {}),
  };
}

/** [2, name, region, activity, date, day, reasons, weather, schedule, risk, photo, packing, nav, route] */
export function toCompact(p: SharedPlan): unknown[] {
  return [
    2,
    p.name,
    p.region ?? null,
    p.activityLabel,
    p.date,
    p.dayLabel,
    p.reasons,
    p.weather ?? null,
    p.schedule.map((i) => (i.kind ? [i.time, i.label, i.kind] : [i.time, i.label])),
    riskToCompact(p.risk),
    p.photo ?? null,
    p.packing.map((i) => {
      const k = (PACK_WORDS as readonly string[]).indexOf(i);
      return k >= 0 ? k : i;
    }),
    p.nav ? [Math.round(p.nav.lat * 1e5) / 1e5, Math.round(p.nav.lon * 1e5) / 1e5, p.nav.label] : null,
    p.route ? routeToCompact(p.route) : null,
  ];
}

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

/** [layer (number or text), featureId, summitLat, summitLon] or ['l', encoded line, summitLat, summitLon] */
function routeToCompact(r: NonNullable<SharedPlan['route']>): unknown[] {
  const summit = r.summit ? [r5(r.summit.lat), r5(r.summit.lon)] : [];
  if (r.track) {
    const k = LAYERS.indexOf(r.track.layer);
    return [k >= 0 ? k : r.track.layer, r.track.featureId, ...summit];
  }
  return ['l', r.line ?? '', ...summit];
}

function routeFromCompact(a: unknown): SharedPlan['route'] | undefined {
  if (!Array.isArray(a) || a.length < 2 || !isStr(a[1])) return undefined;
  const summit = typeof a[2] === 'number' && typeof a[3] === 'number' ? { summit: { lat: a[2], lon: a[3] } } : {};
  if (a[0] === 'l') return a[1] ? { line: a[1], ...summit } : undefined;
  const layer = typeof a[0] === 'number' ? LAYERS[a[0]] : isStr(a[0]) ? a[0] : undefined;
  return layer ? { track: { layer, featureId: a[1] }, ...summit } : undefined;
}

const isStr = (v: unknown): v is string => typeof v === 'string';

export function fromCompact(a: unknown): SharedPlan | undefined {
  if (!Array.isArray(a) || a[0] !== 2 || !isStr(a[1]) || !isStr(a[3]) || !isStr(a[4]) || !isStr(a[5]) || !Array.isArray(a[8])) return undefined;
  const r = a[9] as CompactRisk | undefined;
  if (!r || typeof r !== 'object' || (r.a !== 0 && r.a !== 1)) return undefined;
  const schedule: ScheduleItem[] = (a[8] as unknown[])
    .filter((x): x is [number, string, string?] => Array.isArray(x) && typeof x[0] === 'number' && isStr(x[1]))
    .map(([time, label, kind]) => ({ time, label, ...(isStr(kind) ? { kind: kind as NonNullable<ScheduleItem['kind']> } : {}) }));
  const nav = Array.isArray(a[12]) && typeof a[12][0] === 'number' && typeof a[12][1] === 'number' ? { lat: a[12][0], lon: a[12][1], label: String(a[12][2] ?? 'Ziel') } : undefined;
  return {
    v: 1,
    name: a[1],
    ...(isStr(a[2]) ? { region: a[2] } : {}),
    activityLabel: a[3],
    date: a[4],
    dayLabel: a[5],
    reasons: Array.isArray(a[6]) ? a[6].filter(isStr) : [],
    ...(isStr(a[7]) ? { weather: a[7] } : {}),
    schedule,
    risk: riskFromCompact(r),
    ...(isStr(a[10]) ? { photo: a[10] } : {}),
    packing: Array.isArray(a[11]) ? a[11].map((x) => (typeof x === 'number' ? (PACK_WORDS[x] ?? '') : String(x))).filter(Boolean) : [],
    ...(nav ? { nav } : {}),
    ...((route) => (route ? { route } : {}))(routeFromCompact(a[13])),
  };
}

// --- base64url and compression ------------------------------------------------------------------

function bytesToB64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(data: string): Uint8Array {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** «j…» plain compact JSON (works everywhere, synchronous). */
export function encodeCompactPlain(p: SharedPlan): string {
  return `j${bytesToB64url(new TextEncoder().encode(JSON.stringify(toCompact(p))))}`;
}

/** «z…» deflate-compressed compact JSON where supported, else the plain form. */
export async function encodeCompact(p: SharedPlan): Promise<string> {
  const plain = encodeCompactPlain(p);
  if (typeof CompressionStream === 'undefined') return plain;
  try {
    const z = `z${bytesToB64url(await pipe(new TextEncoder().encode(JSON.stringify(toCompact(p))), new CompressionStream('deflate-raw')))}`;
    return z.length < plain.length ? z : plain;
  } catch {
    return plain;
  }
}

/** Undefined for anything that is not a valid short link (never throws). */
export async function decodeCompact(data: string | undefined): Promise<SharedPlan | undefined> {
  if (!data) return undefined;
  try {
    const kind = data[0];
    const bytes = b64urlToBytes(data.slice(1));
    const json =
      kind === 'z' ? new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))) : kind === 'j' ? new TextDecoder().decode(bytes) : undefined;
    return json ? fromCompact(JSON.parse(json)) : undefined;
  } catch {
    return undefined;
  }
}

/** https://…/Weekendplanner/#s=… (the app opens the shared view for this fragment). */
export function shortShareUrl(data: string, base: string): string {
  const u = new URL(base);
  u.search = '';
  u.hash = `s=${data}`;
  return u.href;
}
