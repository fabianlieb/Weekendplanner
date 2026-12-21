// State of the backup reminder (rules: engine/backupReminder.ts), kept in the settings table.

import { backupDue, snoozed, type BackupState } from '../engine/backupReminder';
import type { PlannerDB } from './db';

const KEY = 'backupState';

export async function getBackupState(db: PlannerDB): Promise<BackupState | undefined> {
  return (await db.settings.get(KEY))?.value as BackupState | undefined;
}

/** Done tours, feedback, own places (without the start list) and marks in the catalogue. */
export async function countItems(db: PlannerDB): Promise<number> {
  const [plans, feedback, own, marks] = await Promise.all([db.weekendPlans.toArray(), db.feedback.count(), db.candidates.toArray(), db.catalogState.count()]);
  const done = plans.reduce((n, p) => n + (p.completed?.length ?? 0), 0);
  return done + feedback + own.filter((c) => !c.id.startsWith('seed-')).length + marks;
}

export async function isBackupDue(db: PlannerDB, now: Date = new Date()): Promise<boolean> {
  return backupDue(await getBackupState(db), await countItems(db), now);
}

export async function markBackedUp(db: PlannerDB, now: Date = new Date()): Promise<void> {
  await db.settings.put({ key: KEY, value: { at: now.toISOString(), items: await countItems(db) } satisfies BackupState });
}

export async function snoozeBackup(db: PlannerDB, now: Date = new Date()): Promise<void> {
  await db.settings.put({ key: KEY, value: snoozed(await getBackupState(db), now) });
}
