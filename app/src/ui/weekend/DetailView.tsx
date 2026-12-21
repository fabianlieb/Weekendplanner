import { getDb } from '../../data/db';
import { currentWeekendPlan, findSuggestion } from '../../data/planner';
import { CATALOG_ATTRIBUTION, getCandidate } from '../../data/catalog';
import { choosePlan, completePlan, removeAdded, setPacked } from '../../data/repositories';
import { packingList } from '../../engine/packing';
import { formatTime, zurichToday } from '../../engine/util';
import { PageHead, Section, showToast, useAsync } from '../components';
import { CalendarButton } from './CalendarButton';
import { ResortSection } from './ResortReport';
import { RouteSection } from './RouteSection';
import { publicGpxUrl } from '../../data/tracks';
import { PlacePicture } from '../media';
import { ShareButton } from './ShareButton';
import { formatClock, formatDuration, planDays, signedTemp } from '../format';
import { googleMapsUrl, navigationTarget, swisstopoUrl } from '../geo';
import { navigate } from '../router';
import { RiskBlock } from './RiskBlock';
import { SLF_URL } from '../../data/snow';
import { REASON, shortDate } from '../../engine/texts';
import { WebcamSection } from './WebcamSection';
import { TransitSection } from './TransitSection';
import { PlanDescription } from './PlanDescription';
import { ScheduleList } from './ScheduleList';
import { HutSection } from './HutSection';
import { TourReport } from './TourReport';
import { LightLine } from './LightLine';
import { overnightRoutes } from '../../data/huts';
import { WeatherChips } from '../WeatherChips';
import { durationText, suggestionTitle } from '../title';
import { Icon } from '../icons';
import { packingIcon } from '../packingIcon';
import { ACTIVITY_KIND, PlaceSymbolIcon } from '../placeSymbols';

export function DetailView({ id }: { id: string | undefined }) {
  const db = getDb();
  const { data, reload } = useAsync(async () => {
    const plan = await currentWeekendPlan(db);
    const s = plan && id ? findSuggestion(plan, id) : undefined;
    const candidate = s ? await getCandidate(db, s.candidateId) : undefined;
    return { plan, s, candidate };
  }, [id]);
  if (!data) return null;
  const { plan, s, candidate } = data;

  const back = (
    <button type="button" className="back-link" onClick={() => navigate('suggestions')}>
      <Icon name="back" size={16} /> Wochenende
    </button>
  );
  if (!plan || !s) {
    return (
      <>
        {back}
        <PageHead title="Plan nicht gefunden" lead="Die Vorschläge wurden inzwischen neu berechnet." />
      </>
    );
  }

  const chosen = plan.chosenId === s.id;
  const isPlanB = plan.planB?.id === s.id;
  const isAdded = plan.added?.some((a) => a.id === s.id) === true;
  const packing = packingList(s, candidate);
  const packed = new Set(plan.packed?.[s.id] ?? []);
  const togglePacked = async (item: string) => {
    const next = new Set(packed);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    await setPacked(db, plan.weekend, s.id, [...next]);
    reload();
  };

  const choose = async () => {
    await choosePlan(db, plan.weekend, s.id);
    showToast('Plan gewählt. Am Vorabend kommt der Check.');
    reload();
  };

  const remove = async () => {
    await removeAdded(db, plan.weekend, s.id);
    showToast('Vom Wochenende entfernt.');
    navigate('suggestions');
  };

  const nav = candidate ? navigationTarget(candidate) : undefined;
  const routes = candidate ? overnightRoutes(candidate) : undefined;
  const transit = s.travel.mode === 'transit';
  // By public transport the journey ends at the start of the activity, not at a parking.
  const navUrl = nav ? googleMapsUrl(transit && candidate ? candidate.valley : nav.point, s.travel.mode) : undefined;

  return (
    <>
      {back}
      <PageHead
        icon={<PlaceSymbolIcon kind={ACTIVITY_KIND[s.activity]} size={24} />}
        overline={[isPlanB ? 'Plan B' : isAdded ? 'Von dir hinzugefügt' : undefined, planDays(s), durationText(s)].filter(Boolean).join(' · ')}
        title={suggestionTitle(s)}
        {...(s.region ? { lead: s.region } : {})}
        help={
          <ul>
            <li>
              <strong>Stündliches Wetter:</strong> {s.activity === 'photo' ? 'am Fotostandort' : 'oben, während der Aktivität'}; Böen in km/h, Sonne in Minuten pro
              Stunde.
            </li>
            <li>
              <strong>Packliste:</strong> eigene Ergänzungen pro Ort im Editor der Liste («Zusätzlich mitnehmen»).
            </li>
            <li>
              <strong>Route:</strong> Angaben ohne Gewähr, der Verlauf hängt von den Verhältnissen ab.
            </li>
          </ul>
        }
      />

      <PlacePicture candidateId={s.candidateId} />

      <RiskBlock risk={s.risk} />

      <div className="stack-sm">
        {s.weather && <WeatherChips w={s.weather} activity={s.activity} slot={s.slot} large />}
        <span className="small">{s.reasons.join(' ')}</span>
        {s.newArea && <span className="small">{REASON.newArea(s.newArea)}</span>}
        {s.snowQuality && (
          <span className="small icon-line">
            <Icon name="snow" size={16} />
            <span>Schnee: {s.snowQuality.text}. Grobe Schätzung aus der Wetterprognose.</span>
          </span>
        )}
        {s.snow && (
          <span className="tiny muted icon-line">
            <Icon name="snow" size={16} />
            <span>
              Schnee gemessen: {s.snow.depthCm} cm, Neuschnee 3 Tage {s.snow.newSnow3dCm} cm · Station {s.snow.station} {s.snow.elevation} m ({s.snow.distanceKm} km) ·{' '}
              {shortDate(s.snow.date)} ·{' '}
              <a href={SLF_URL} target="_blank" rel="noreferrer">
                SLF
              </a>
            </span>
          </span>
        )}
      </div>

      <ResortSection candidate={candidate} saved={s.resort} />

      <WebcamSection candidate={candidate} />

      <PlanDescription s={s} candidate={candidate} />

      <Section title="Zeitplan" aside={`${formatDuration(s.travel.minutes)} ${transit ? 'ÖV' : 'Auto'}${s.travel.estimated ? ' (geschätzt)' : ''} ab ${s.travel.startPointName}`}>
        <ScheduleList items={s.schedule} date={s.date} mode={s.travel.mode} />
      </Section>

      {transit && <TransitSection s={s} />}

      {s.weather && (
        <details className="more">
          <summary>Wetter Stunde für Stunde</summary>
          <table className="hours">
            <thead>
              <tr>
                <th scope="col">Zeit</th>
                <th scope="col">Temp.</th>
                <th scope="col">Böen</th>
                <th scope="col">Wolken</th>
                <th scope="col">Sonne</th>
              </tr>
            </thead>
            <tbody>
              {s.weather.hours.map((h) => (
                <tr key={h.hour}>
                  <td>{String(h.hour).padStart(2, '0')}:00</td>
                  <td>{signedTemp(h.temperature)}</td>
                  <td>{h.windGusts}</td>
                  <td>{h.cloudCover} %</td>
                  <td>{h.sunshineMinutes === undefined ? '–' : `${h.sunshineMinutes}′`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <span className="tiny muted">
            {s.weather.model}
            {plan.weather?.fetchedAt ? ` · Stand ${formatClock(plan.weather.fetchedAt)}` : ''} · Weather data by Open-Meteo.com
          </span>
        </details>
      )}

      <details className="more" id="packliste" open={chosen && packed.size > 0 && packed.size < packing.length}>
        <summary>
          Packliste · {packed.size} von {packing.length}
        </summary>
        <div className="pack-list">
          {packing.map((item) => (
            <label key={item} className="check">
              <input type="checkbox" checked={packed.has(item)} onChange={() => void togglePacked(item)} />
              <span className={`pack-icon${packed.has(item) ? ' muted' : ''}`}>
                <Icon name={packingIcon(item)} size={20} />
              </span>
              <span className={packed.has(item) ? 'muted' : ''}>{item}</span>
            </label>
          ))}
        </div>
      </details>

      {s.activity === 'ski_tour' && <TourReport s={s} candidate={candidate} weekend={plan.weekend} checked={plan.startChecks?.[s.id] ?? []} onChange={reload} />}

      <HutSection candidate={candidate} />

      {routes ? (
        <>
          <RouteSection candidate={routes.approach} title="GPS-Track Zustieg (Samstag)" />
          {routes.tour && <RouteSection candidate={routes.tour} title="GPS-Track Tour ab Hütte (Sonntag)" />}
        </>
      ) : (
        <RouteSection candidate={candidate} />
      )}

      <Section title="Unterwegs">
        {s.photo && (
          <span className="small">
            Fotospot {s.photo.spotName} · {s.photo.lightLabel} um {formatTime(s.photo.time)}
          </span>
        )}
        <LightLine s={s} candidate={candidate} />
        {nav && !transit && <span className="small">Ziel fürs Auto: {nav.label}</span>}
        {candidate?.difficulty && <span className="small">Schwierigkeit: {candidate.difficulty}</span>}
        {s.priceChf !== undefined && <span className="small">Tageskarte CHF {s.priceChf}</span>}
        <div className="row-wrap">
          {candidate && !publicGpxUrl(candidate) && (
            <a className="btn btn-label" href={swisstopoUrl(candidate.summit)} target="_blank" rel="noreferrer">
              <Icon name="topo" size={20} /> swisstopo
            </a>
          )}
          {candidate?.link && !candidate.overnight && (
            <a className="btn" href={candidate.link} target="_blank" rel="noreferrer">
              {candidate.source?.includes('SAC') ? 'SAC-Tourenportal' : candidate.source?.includes('SchweizMobil') ? 'SchweizMobil' : 'Link'}
            </a>
          )}
        </div>
        {candidate?.note && <span className="tiny muted">{candidate.note}</span>}
        <button type="button" className="btn btn-sos" onClick={() => navigate('sos')}>
          <Icon name="call" size={18} /> Notfall: Rega 1414 · Position
        </button>
        {candidate?.source && candidate.kind !== 'ski_resort' && (
          <span className="tiny muted">Route aus dem Katalog ({CATALOG_ATTRIBUTION}), ohne Gewähr.</span>
        )}
      </Section>

      {isAdded && !chosen && (
        <button type="button" className="btn" onClick={() => void remove()}>
          Vom Wochenende entfernen
        </button>
      )}

      <div className="action-bar">
        {chosen && s.date <= zurichToday() ? (
          <button
            type="button"
            className="btn btn-done grow"
            onClick={() =>
              void completePlan(db, plan.weekend).then(() => {
                showToast('Tour abgeschlossen und im Tourenbuch eingetragen.');
                navigate('suggestions');
              })
            }
          >
            <Icon name="check" size={20} /> Tour abschliessen
          </button>
        ) : chosen ? (
          <button type="button" className="btn btn-dark grow" onClick={() => navigate('check')}>
            Dein Plan · Vorabend-Check
          </button>
        ) : (
          <button type="button" className="btn btn-primary grow" onClick={() => void choose()}>
            Plan wählen
          </button>
        )}
        <CalendarButton s={s} candidate={candidate} tall />
        <ShareButton s={s} candidate={candidate} tall />
        {navUrl && (
          <a
            className="btn btn-icon tall"
            href={navUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`${transit ? 'ÖV-Route' : 'Navigation'} mit Google Maps: ${transit ? 'Start' : (nav?.label ?? 'Ziel')}`}
            title={transit ? 'ÖV-Route (Google Maps)' : 'Navigation (Google Maps)'}
          >
            <Icon name="pin" size={24} />
          </a>
        )}
      </div>
    </>
  );
}
