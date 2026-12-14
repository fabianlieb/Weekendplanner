// IndexedDB via Dexie. All data stays on the device.

import { Dexie, type Table } from 'dexie';
import type {
  Candidate,
  ExclusionReason,
  Feedback,
  IsoDate,
  PlanB,
  PointDayWeather,
  RiskEntry,
  StartPoint,
  Suggestion,
  WeekendInput,
} from '../engine/types';
import type { RadarHit } from '../engine/radar';
import type { ImageCacheRow } from './placeImages';
import type { TrackCacheRow } from './tracks';
import type { TravelCacheRow } from './routing';
import type { ProfileCacheRow } from './elevation';
import type { ViewCacheRow } from './lakeView';
import { LEGACY_SEED_NOTES, SEED_LIFTS, SEED_PHOTO_ACCESS } from './seed';

export interface StoredRiskEntry extends RiskEntry {
  /** `${candidateId}|${date}` — one entry per tour and day; a new tap replaces it. */
  key: string;
  enteredAt: string;
}

export interface SettingsRow<T = unknown> {
  key: string;
  value: T;
}

export interface EveningCheckRecord {
  checkedAt: string;
  date: IsoDate;
  /** «hut»: Sonntags-Check of a two-day plan (Saturday evening / Sunday morning). */
  kind?: 'hut';
  status: 'holds' | 'switch';
  reason?: string;
  alternativeId?: string;
}

export interface CompletedTour {
  suggestion: Suggestion | PlanB;
  completedAt: string;
  /** The place was marked «schon gemacht» by this (undone with «Rückgängig»). */
  markedDone: boolean;
}

/** Suggestions of one weekend, the chosen plan and the evening checks. */
export interface WeekendPlan {
  /** Saturday of the weekend (or Sunday if computed on a Sunday). */
  weekend: IsoDate;
  createdAt: string;
  /** Day the suggestions were computed (risk entries valid on this day). */
  computedOn: IsoDate;
  input: WeekendInput;
  suggestions: Suggestion[];
  planB?: PlanB;
  /** Places the user added from the list («Zum Wochenende hinzufügen»); they pass the same rules as suggestions. */
  added?: Suggestion[];
  chosenId?: string;
  /** Snapshot of the chosen suggestion: it stays even if a later recomputation no longer lists it. */
  chosen?: Suggestion | PlanB;
  /** Tours ticked off as done («Tour abschliessen»); then no plan is active and another can be chosen. */
  completed?: CompletedTour[];
  checks: EveningCheckRecord[];
  /** Number of candidates not suggested at all, per reason (a candidate may count for several). */
  excludedSummary?: Partial<Record<ExclusionReason, number>>;
  weather?: { fetchedAt?: string; fromStaleCache: boolean; error?: string };
  /** Favourite places with very good conditions in the coming days. */
  radar?: RadarHit[];
  /** Packing list items ticked off, per suggestion id. */
  packed?: Record<string, string[]>;
  /** Checklist before the start ticked off, per suggestion id. */
  startChecks?: Record<string, string[]>;
  /** Tours that only lack today's Skitourenguru colour (would fit otherwise). */
  awaitingColour?: string[];
  /** Ad-hoc start point (current location) the plan was computed from. */
  startPoint?: StartPoint;
}

/** The user's markings for a catalogue entry. */
export interface CatalogStateRow {
  id: string;
  favorite?: boolean;
  done?: boolean;
  /** Never suggest this catalogue entry. */
  hidden?: boolean;
}

export interface WeatherCacheRow {
  /** Point key, see `pointKey`. */
  key: string;
  fetchedAt: string;
  days: Record<IsoDate, PointDayWeather>;
}

export class PlannerDB extends Dexie {
  settings!: Table<SettingsRow, string>;
  candidates!: Table<Candidate, string>;
  riskEntries!: Table<StoredRiskEntry, string>;
  feedback!: Table<Feedback, string>;
  weekendPlans!: Table<WeekendPlan, string>;
  weatherCache!: Table<WeatherCacheRow, string>;
  catalogState!: Table<CatalogStateRow, string>;
  imageCache!: Table<ImageCacheRow, string>;
  trackCache!: Table<TrackCacheRow, string>;
  travelCache!: Table<TravelCacheRow, string>;
  profileCache!: Table<ProfileCacheRow, string>;
  viewCache!: Table<ViewCacheRow, string>;

  constructor(name = 'wochenend-planer') {
    super(name);
    this.version(1).stores({
      settings: 'key',
      candidates: 'id, kind, done, active',
      riskEntries: 'key, candidateId, date',
      feedback: 'weekend',
      weekendPlans: 'weekend',
      weatherCache: 'key, fetchedAt',
    });
    this.version(2).stores({ catalogState: 'id' });
    this.version(3).stores({ imageCache: 'id', trackCache: 'id' });
    this.version(4).stores({ travelCache: 'id' });
    this.version(5).stores({ profileCache: 'id' });
    this.version(6).stores({ viewCache: 'id' });
    // Start-list photo spots: valley station and railway (they were «15 min» from the fog-sea valley).
    this.version(7)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('candidates')
          .toCollection()
          .modify((c: Candidate) => {
            const fix = SEED_PHOTO_ACCESS[c.id];
            if (!fix || c.access !== undefined) return;
            c.access = fix.access;
            if (!c.parking && fix.parking) c.parking = fix.parking;
            if (fix.approachMinutes !== undefined) c.approachMinutes = fix.approachMinutes;
            if (fix.lift && !c.lift) c.lift = fix.lift;
            if (fix.note) c.note = c.note ? `${fix.note} ${c.note}` : fix.note;
          }),
      );
    // Railway timetables of the start-list photo spots (read 28.11.2026). Only where no own times were
    // entered: no times, or the assumed S10 times of version 7.
    this.version(8)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('candidates')
          .toCollection()
          .modify((c: Candidate) => {
            const hours = SEED_LIFTS[c.id];
            if (!hours || c.access !== 'lift') return;
            const assumed = c.lift && c.lift.first === 360 && c.lift.last === 1380 && c.lift.rideMinutes === 25 && !c.lift.periods;
            if (c.lift && !assumed) return;
            c.lift = hours;
            const fix = SEED_PHOTO_ACCESS[c.id];
            if (!fix?.note) return;
            const own = LEGACY_SEED_NOTES.reduce((n, old) => n.replace(old, ''), c.note ?? '').trim();
            c.note = own ? `${fix.note} ${own}` : fix.note;
          }),
      );
  }
}

let instance: PlannerDB | undefined;

/** The app's database (created lazily). */
export function getDb(): PlannerDB {
  instance ??= new PlannerDB();
  return instance;
}
