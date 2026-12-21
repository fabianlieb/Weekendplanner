// Tourenbuch: chosen plans with their result, totals, a map of the done places and the evaluation.
import { lazy, Suspense } from 'react';
import { getCatalog } from '../../data/catalog';
import { getDb } from '../../data/db';
import { buildLogbook, logTotals, seasonOf, seasonReview, type LogEntry, type LogStatus } from '../../data/logbook';
import { loadSlfRegions } from '../../data/slf';
import { AREA_NAMES, areaAt, areaName } from '../../engine/areas';
import { listFeedback, listWeekendPlans } from '../../data/repositories';
import { ACTIVITY_LABEL } from '../../engine/texts';
import type { Activity, Candidate } from '../../engine/types';
import { zurichToday } from '../../engine/util';
import { PageHead, Section, useAsync } from '../components';
import { navigate } from '../router';
import { BackToProfile } from './ProfileHub';
import { ACTIVITY_KIND, PlaceSymbolIcon } from '../placeSymbols';

const LogbookMap = lazy(() => import('./LogbookMap').then((m) => ({ default: m.LogbookMap })));

const STATUS: Record<LogStatus, string> = { done: 'gemacht', not_done: 'nicht umgesetzt', open: 'ohne Rückmeldung', planned: 'geplant' };
const thousands = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
const dateText = (d: string) => new Intl.DateTimeFormat('de-CH', { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit' }).format(new Date(`${d}T12:00:00`));

export function LogbookScreen() {
  const db = getDb();
  const { data: loaded } = useAsync(async () => {
    const [plans, feedback, catalog, own, regions] = await Promise.all([listWeekendPlans(db), listFeedback(db), getCatalog(db), db.candidates.toArray(), loadSlfRegions(db)]);
    const byId = new Map<string, Candidate>([...catalog, ...own].map((c) => [c.id, c]));
    // Area per entry for the season review and the region map.
    const log = buildLogbook(plans, feedback, byId, zurichToday()).map((e) => {
      const area = e.point ? areaAt([e.point], regions) : undefined;
      return area ? { ...e, area } : e;
    });
    // Computed once here (stable for the map).
    const visitedAreas = [...new Set(log.filter((e) => (e.status === 'done' || e.status === 'open') && e.area).map((e) => e.area!))];
    return { log, regions, visitedAreas };
  }, []);
  if (!loaded) return null;
  const { log: data, regions, visitedAreas } = loaded;
  const totals = logTotals(data);
  const done = data.filter((e) => e.status === 'done' && e.point);
  const review = seasonReview(data, seasonOf(zurichToday()));
  const openAreas = Object.keys(AREA_NAMES)
    .filter((a) => !visitedAreas.includes(a))
    .sort((a, b) => Number(a.padEnd(2, '0')) - Number(b.padEnd(2, '0')));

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
                  <PlaceSymbolIcon kind={ACTIVITY_KIND[a]} size={24} />
                  <strong>{n}</strong> {ACTIVITY_LABEL[a]}
                </span>
              ))}
            </div>
          )}

          <Section title={`Saison ${review.season}`}>
            {review.tours > 0 ? (
              <span className="small">
                {review.tours} {review.tours === 1 ? 'Tour' : 'Touren'} · {thousands(review.elevationGain)} Hm · {review.places} {review.places === 1 ? 'Ziel' : 'Ziele'}
                {review.hutNights ? ` · ${review.hutNights} ${review.hutNights === 1 ? 'Hüttennacht' : 'Hüttennächte'}` : ''}
              </span>
            ) : (
              <span className="small muted">In dieser Saison noch keine Tour mit Rückmeldung «umgesetzt».</span>
            )}
            {review.areas.length > 0 && (
              <span className="small">
                Regionen: {review.areas.map(areaName).join(', ')}
                {review.newAreas.length ? ` (neu: ${review.newAreas.map(areaName).join(', ')})` : ''}
              </span>
            )}
            {regions.length > 0 && visitedAreas.length > 0 && (
              <span className="tiny muted">
                Noch nicht besucht ({openAreas.length}): {openAreas.map(areaName).join(', ')}.
              </span>
            )}
          </Section>

          {(done.length > 0 || visitedAreas.length > 0) && (
            <Suspense fallback={null}>
              <LogbookMap entries={done} regions={regions} visitedAreas={visitedAreas} />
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
      <PlaceSymbolIcon kind={ACTIVITY_KIND[e.activity]} size={24} />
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
