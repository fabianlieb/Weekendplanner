// Reminder on the weekend page: profile and Tourenbuch live only on this device.

import { getBackupState, isBackupDue, snoozeBackup } from '../../data/backupReminder';
import { getDb } from '../../data/db';
import { useAsync } from '../components';
import { formatDay } from '../format';
import { saveBackup } from '../saveBackup';

export function BackupReminder() {
  const db = getDb();
  const { data, reload } = useAsync(async () => ({ due: await isBackupDue(db), last: (await getBackupState(db))?.at }), []);
  if (!data?.due) return null;
  return (
    <div className="prompt-card backup-card">
      <span className="small">
        <strong>{data.last ? `Letztes Backup: ${formatDay(data.last)}` : 'Noch kein Backup'}</strong> Profil und Tourenbuch liegen nur auf diesem Gerät.
      </span>
      <div className="row">
        <button type="button" className="btn btn-dark grow" onClick={() => void saveBackup(db).then(reload)}>
          Jetzt sichern
        </button>
        <button type="button" className="btn" onClick={() => void snoozeBackup(db).then(reload)}>
          Später
        </button>
      </div>
    </div>
  );
}
