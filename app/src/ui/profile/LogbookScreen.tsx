// Tourenbuch: chosen plans with their result, totals, a map of the done places and the evaluation.
import { lazy, Suspense } from 'react';
import { getCatalog } from '../../data/catalog';
import { getDb } from '../../data/db';
import { buildLogbook, logTotals, type LogEntry, type LogStatus } from '../../data/logbook';
import { listFeedback, listWeekendPlans } from '../../data/repositories';
import { ACTIVITY_LABEL } from '../../engine/texts';
import type { Activity, Candidate } from '../../engine/types';
import { zurichToday } from '../../engine/util';
import { PageHead, Section, useAsync } from '../components';
import { SportIcon } from '../icons';
import { navigate } from '../router';
import { BackToProfile } from './ProfileHub';

const LogbookMap = lazy(() => import('./LogbookMap').then((m) => ({ default: m.LogbookMap })));

const STATUS: Record<LogStatus, string> = { done: 'gemacht', not_done: 'nicht umgesetzt', open: 'ohne Rückmeldung', planned: 'geplant' };
const thousands = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
const dateText = (d: string) => new Intl.DateTimeFormat('de-CH', { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit' }).format(new Date(`${d}T12:00:00`));

export function LogbookScreen() {
  const db = getDb();
  const { data } = useAsync(async () => {
    const [plans, feedback, catalog, own] = await Promise.all([listWeekendPlans(db), listFeedback(db), getCatalog(db), db.candidates.toArray()]);
    const byId = new Map<string, Candidate>([...catalog, ...own].map((c) => [c.id, c]));
    return buildLogbook(plans, feedback, byId, zurichToday());
  }, []);
  if (!data) return null;
  const totals = logTotals(data);
  const done = data.filter((e) => e.status === 'done' && e.point);

  return (
    <>
      <BackToProfile />
      <PageHead overline="Profil" title="Tourenbuch" lead={data.length ? `${totals.done} gemacht · ${thousands(totals.elevationGain)} Höhenmeter` : undefined} />

      {data.length === 0 ? (
        <span className="small muted">Noch leer. Wähle am Wochenende einen Plan («Plan wählen») und gib am Sonntag Feedback – dann erscheint er hier.</span>
      ) : (
        <>
          {Object.keys(totals.perActivity).length > 0 && (
            <div className="log-totals">
              {(Object.entries(totals.perActivity) as [Activity, number][]).map(([a, n]) => (
                <span key={a} className="log-total">
                  <SportIcon activity={a} />
                  <strong>{n}</strong> {ACTIVITY_LABEL[a]}
                </span>
              ))}
            </div>
          )}

          {done.length > 0 && (
            <Suspense fallback={null}>
              <LogbookMap entries={done} />
            </Suspense>
          )}

          <Section title="Wochenenden">
            <ul className="log-list">
              {data.map((e) => (
                <LogRow key={`${e.weekend}-${e.candidateId}`} e={e} />
              ))}
            </ul>
          </Section>
        </>
      )}

      <Section title="Auswertung">
        <span className="small">Umsetzungsrate, passende Vorschläge und Trefferquote pro Sportart.</span>
        <button type="button" className="btn" onClick={() => navigate('stats')}>
          Auswertung öffnen
        </button>
      </Section>
    </>
  );
}

function LogRow({ e }: { e: LogEntry }) {
  return (
    <li className={`log-row ${e.status}`}>
      <SportIcon activity={e.activity} />
      <span className="log-text">
        <strong>{e.name}</strong>
        <span className="tiny muted">
          {dateText(e.date)} · {e.activityLabel}
          {e.elevationGain ? ` · ${thousands(e.elevationGain)} Hm` : ''}
          {e.fits !== undefined ? ` · ${e.fits ? 'passte' : 'passte nicht'}` : ''}
        </span>
      </span>
      <span className={`log-status ${e.status}`}>{STATUS[e.status]}</span>
    </li>
  );
}
