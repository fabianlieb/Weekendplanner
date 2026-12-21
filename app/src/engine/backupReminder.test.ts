import { describe, expect, it } from 'vitest';
import { backupDue, snoozed } from './backupReminder';

const NOW = new Date('2026-12-22T18:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 3600000).toISOString();

describe('backup reminder', () => {
  it('nothing to lose: no reminder', () => {
    expect(backupDue(undefined, 0, NOW)).toBe(false);
  });
  it('never backed up, but there are entries', () => {
    expect(backupDue(undefined, 1, NOW)).toBe(true);
  });
  it('an old backup counts only if something changed since', () => {
    expect(backupDue({ at: daysAgo(40), items: 3 }, 4, NOW)).toBe(true);
    expect(backupDue({ at: daysAgo(40), items: 3 }, 3, NOW)).toBe(false);
    expect(backupDue({ at: daysAgo(5), items: 3 }, 9, NOW)).toBe(false);
  });
  it('«Später» pauses it for some days', () => {
    const s = snoozed(undefined, NOW);
    expect(backupDue(s, 1, new Date(NOW.getTime() + 6 * 24 * 3600000))).toBe(false);
    expect(backupDue(s, 1, new Date(NOW.getTime() + 8 * 24 * 3600000))).toBe(true);
  });
});
