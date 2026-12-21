import { useState } from 'react';
import { importJson, type ImportMode, type ValidationResult } from '../../data/backup';
import { getBackupState, markBackedUp } from '../../data/backupReminder';
import { getDb } from '../../data/db';
import { Choice, PageHead, Section, showToast, useAsync } from '../components';
import { navigate } from '../router';
import { formatDay } from '../format';
import { saveBackup } from '../saveBackup';
import { SEED_CANDIDATES } from '../../data/seed';
import { THRESHOLDS } from '../../engine/thresholds';
import { loadSeed } from './CandidatesScreen';
import { Icon } from '../icons';

export function BackupScreen() {
  const db = getDb();
  const { data: counts, reload } = useAsync(
    async () => ({
      candidates: await db.candidates.count(),
      risks: await db.riskEntries.count(),
      feedback: await db.feedback.count(),
      plans: await db.weekendPlans.count(),
      lastBackup: (await getBackupState(db))?.at,
    }),
    [],
  );
  const [mode, setMode] = useState<ImportMode>('merge');
  const [result, setResult] = useState<ValidationResult>();

  const doExport = async () => {
    if (await saveBackup(db)) reload();
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    if (mode === 'replace' && !window.confirm('Alle Daten auf diesem Gerät (Profil, Liste, Risiko, Feedback, Pläne) durch das Backup ersetzen?')) return;
    const r = await importJson(db, await file.text(), mode);
    setResult(r);
    // After restoring everything from a file, that file is the backup.
    if (r.ok && r.data.kind === 'backup' && mode === 'replace') await markBackedUp(db);
    if (r.ok) showToast('Import abgeschlossen.');
    reload();
  };

  const addSeed = async () => {
    const n = await loadSeed();
    showToast(n ? `${n} Einträge aus der Startliste hinzugefügt.` : 'Startliste ist schon vollständig vorhanden.');
    reload();
  };

  return (
    <div className="stack">
      <button type="button" className="back-link" onClick={() => navigate('profile', { page: 'prefs' })}>
        <Icon name="back" size={16} /> Präferenzen
      </button>
      <PageHead
        overline="Profil"
        title="Backup & Import"
        lead="Daten liegen nur auf diesem Gerät – regelmässig sichern."
        help={
          <ul>
            <li>
              <strong>Export:</strong> Profil, Liste mit Merkliste, Risiko, Feedback, Pläne und Tourenbuch als Datei. Auf dem iPhone am besten «In Dateien sichern» (iCloud Drive).
            </li>
            <li>
              <strong>Erinnerung:</strong> Die Startseite erinnert ans Sichern, wenn seit dem letzten Backup mehr als {THRESHOLDS.backup.remindAfterDays} Tage
              vergangen und Einträge dazugekommen sind.
            </li>
            <li>
              <strong>Startliste:</strong> {SEED_CANDIDATES.length} Beispiele (Ski, Skitour, Schneeschuh, Fotospots); bestehende Einträge bleiben. Koordinaten und
              Zeiten bitte prüfen.
            </li>
          </ul>
        }
      />

      <Section title="Export" aside={counts ? `${counts.candidates} Einträge · ${counts.feedback} Feedbacks` : undefined}>
        <button type="button" className="btn btn-dark" onClick={() => void doExport()}>
          Backup als JSON speichern
        </button>
        <span className="tiny muted">{counts?.lastBackup ? `Letztes Backup: ${formatDay(counts.lastBackup)}` : 'Noch kein Backup gemacht.'}</span>
      </Section>

      <Section title="Import">
        <Choice<ImportMode>
          label="Import-Art"
          options={[
            { value: 'merge', label: 'Zusammenführen' },
            { value: 'replace', label: 'Alles ersetzen' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <span className="tiny muted">
          {mode === 'merge'
            ? 'Fügt hinzu und überschreibt Einträge mit gleicher ID. Eine reine Kandidatenliste wird immer zusammengeführt.'
            : 'Löscht Profil, Liste, Risiko, Feedback und Pläne auf diesem Gerät und übernimmt das Backup.'}
        </span>
        <label className="btn">
          JSON-Datei wählen
          <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void doImport(e.target.files?.[0])} />
        </label>
        {result && !result.ok && (
          <div className="errors" role="alert">
            <strong>Import abgebrochen, nichts wurde geändert:</strong>
            {result.errors.slice(0, 12).map((e) => (
              <div key={e}>{e}</div>
            ))}
            {result.errors.length > 12 && <div>… und {result.errors.length - 12} weitere</div>}
          </div>
        )}
        {result?.ok && (
          <span className="small">
            Übernommen: {result.data.candidates.length} Einträge
            {result.data.kind === 'backup' && `, ${result.data.riskEntries.length} Risikoeinträge, ${result.data.feedback.length} Feedbacks`}.
            {result.warnings.map((w) => (
              <span key={w} className="muted">
                {' '}
                {w}
              </span>
            ))}
          </span>
        )}
      </Section>

      <Section title="Startliste">
        <span className="small muted">{SEED_CANDIDATES.length} Beispielorte.</span>
        <button type="button" className="btn" onClick={() => void addSeed()}>
          Startliste hinzufügen
        </button>
      </Section>
    </div>
  );
}
