// Open lifts, pistes and snow of a ski area: a line on the cards, a section in the plan and on the
// place page. Always the current report; the one stored with the plan only if none can be loaded.

import { getDb } from '../../data/db';
import { liftRadarPage, resortsNow } from '../../data/resortReports';
import { isCurrent, matchResort, type ResortReport } from '../../engine/resort';
import type { Candidate } from '../../engine/types';
import { Section, useAsync } from '../components';
import { formatClock } from '../format';
import { Icon } from '../icons';
import { hostOf, resortFigures, resortLine } from '../resortText';
import { StatRow } from './SuggestionCard';

type Place = Pick<Candidate, 'id' | 'name' | 'kind' | 'valley' | 'summit'>;

export function useResort(candidate: Place | undefined, saved?: ResortReport): { report: ResortReport | undefined; loading: boolean } {
  const ski = candidate?.kind === 'ski_resort';
  const { data, loading } = useAsync(async () => (ski ? matchResort(candidate, await resortsNow(getDb())) : undefined), [candidate?.id]);
  return { report: data ?? (saved && isCurrent(saved, new Date()) ? saved : undefined), loading };
}

export function ResortLine({ candidate, saved }: { candidate: Place | undefined; saved?: ResortReport | undefined }) {
  const { report } = useResort(candidate, saved);
  if (!report) return null;
  return (
    <span className="small icon-line">
      <Icon name="lift" size={16} />
      <span>{resortLine(report)}</span>
    </span>
  );
}

export function ResortSection({ candidate, saved }: { candidate: Place | undefined; saved?: ResortReport | undefined }) {
  const { report, loading } = useResort(candidate, saved);
  if (candidate?.kind !== 'ski_resort') return null;
  if (!report) {
    if (loading) return null;
    return (
      <Section title="Lifte und Pisten">
        <span className="small muted">Für dieses Skigebiet gibt es keine aktuelle Meldung. Offene Lifte und Pisten auf der Website des Skigebiets prüfen.</span>
      </Section>
    );
  }
  const figures = resortFigures(report);
  return (
    <Section title="Lifte und Pisten" aside={`Stand ${formatClock(report.checkedAt)}`}>
      {figures.length > 0 ? <StatRow stats={figures} /> : <span className="small">{report.status === 'closed' ? 'Das Skigebiet meldet geschlossen.' : resortLine(report)}</span>}
      {report.status === 'closed' && <span className="small muted">Manche Gebiete öffnen nur am Wochenende – vor der Fahrt beim Skigebiet prüfen.</span>}
      <span className="tiny muted">
        {report.name}, gemeldeter Stand, nicht die Prognose für den Tag des Plans.{report.kmEstimated ? ' Offene Kilometer geschätzt.' : ''} Quelle:{' '}
        <a href={liftRadarPage(report.id)} target="_blank" rel="noreferrer">
          LiftRadar
        </a>
        {report.sources.map((u) => (
          <span key={u}>
            ,{' '}
            <a href={u} target="_blank" rel="noreferrer">
              {hostOf(u)}
            </a>
          </span>
        ))}
      </span>
    </Section>
  );
}
