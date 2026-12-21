// «Backup speichern» from the backup page and from the reminder on the weekend page.

import { backupFileName, exportData } from '../data/backup';
import { markBackedUp } from '../data/backupReminder';
import type { PlannerDB } from '../data/db';
import { showToast } from './components';
import { shareOrDownload } from './files';

/** False if the user cancelled the share sheet: then nothing counts as backed up. */
export async function saveBackup(db: PlannerDB): Promise<boolean> {
  const saved = await shareOrDownload(backupFileName(), JSON.stringify(await exportData(db), null, 2));
  if (!saved) return false;
  await markBackedUp(db);
  showToast('Backup gespeichert.');
  return true;
}
