// When to remind of the backup: the data lives only on this device.

import { THRESHOLDS } from './thresholds';

/** Last backup, and how much there was to lose then (see countItems). */
export interface BackupState {
  at?: string;
  items?: number;
  /** «Später»: no reminder before this time. */
  snoozedUntil?: string;
}

const DAY_MS = 24 * 3600000;

/**
 * Due when something would be lost: never backed up and there are entries, or the last backup is old
 * and entries were added since. `items` = done tours, feedback, own places and marks in the catalogue.
 */
export function backupDue(state: BackupState | undefined, items: number, now: Date): boolean {
  const t = THRESHOLDS.backup;
  if (items === 0) return false;
  if (state?.snoozedUntil && now.getTime() < Date.parse(state.snoozedUntil)) return false;
  if (!state?.at) return true;
  return items !== state.items && now.getTime() - Date.parse(state.at) >= t.remindAfterDays * DAY_MS;
}

export function snoozed(state: BackupState | undefined, now: Date): BackupState {
  return { ...(state ?? {}), snoozedUntil: new Date(now.getTime() + THRESHOLDS.backup.snoozeDays * DAY_MS).toISOString() };
}
