import { getDb } from '../../data/db';
import { adoptAlternative, runEveningCheck, type EveningCheckOutcome } from '../../data/planner';
import type { WeatherMeta } from '../../data/weatherService';
import type { ReactNode } from 'react';
import { CHECK_HOLDS, CHECK_NAME, CHECK_NO_WEATHER, CHECK_REASON, CHECK_SWITCH, DAY_LABEL, HUT_CHECK, shortDate } from '../../engine/texts';
import type { Suggestion } from '../../engine/types';
import { formatTime, zurichToday } from '../../engine/util';
import { Notice, PageHead, showToast, useAsync } from '../components';
import { formatClock } from '../format';
import { navigate } from '../router';
import { RiskBlock } from './RiskBlock';
import { SuggestionCard } from './SuggestionCard';
import { suggestionTitle } from '../title';
import { Icon } from '../icons';

const departure = (s: Suggestion) => s.schedule[0]?.time;

export function CheckView() {
  const db = getDb();
  const today = zurichToday();
  const { data: outcome, loading, reload } = useAsync(() => runEveningCheck(db), []);
  // On the day of the plan itself it is the morning check; for a two-day plan from Saturday evening the Sonntags-Check.
  const hut = outcome?.status === 'hut' || (outcome?.status === 'no_weather' && outcome.hut);
  const morning = !hut && !!outcome && 'chosen' in outcome && outcome.chosen?.date === today;

  const head = (
    <>
      <button type="button" className="back-link" onClick={() => navigate('thursday')}>
        <Icon name="back" size={16} /> Wochenende
      </button>
      <PageHead
        overline={`${shortDate(today)} · ${hut ? CHECK_NAME.hut : morning ? CHECK_NAME.morning : CHECK_NAME.evening}`}
        title={hut ? 'Hält die Tour am Sonntag?' : morning ? 'Hält der Plan heute?' : 'Hält der Plan?'}
        {...(hut
          ? { lead: 'Mit dem Bulletin von 17:00 bzw. dem Morgen-Update (08:00) und dem neuesten Wetter. Die App informiert nur – entscheiden tust du, am besten mit dem Hüttenwart.' }
          : morning
            ? { lead: 'Mit dem neuesten Wetter von heute früh. Bei Touren: SLF-Bulletin nach dem Morgen-Update (08:00) nochmals ansehen.' }
            : {})}
      />
    </>
  );
  if (loading || !outcome) {
    return (
      <>
        {head}
        <span className="small muted">Prüfe mit aktuellem Wetter und den Farben von heute …</span>
      </>
    );
  }

  if (outcome.status === 'no_plan') {
    return (
      <>
        {head}
        <Notice>Für dieses Wochenende gibt es noch keine Vorschläge.</Notice>
        <button type="button" className="btn btn-primary" onClick={() => navigate('thursday')}>
          Vorschläge berechnen
        </button>
      </>
    );
  }

  if (outcome.status === 'no_choice') {
    return (
      <>
        {head}
        <Notice>Du hast noch keinen Plan gewählt. Öffne einen Vorschlag und tippe auf «Plan wählen».</Notice>
        <button type="button" className="btn btn-dark" onClick={() => navigate('thursday')}>
          Zu den Vorschlägen
        </button>
      </>
    );
  }

  if (outcome.status === 'past') {
    return (
      <>
        {head}
        <Notice>Dein Plan war am {DAY_LABEL[outcome.chosen.day]}. Wie lief es?</Notice>
        <button type="button" className="btn btn-primary" onClick={() => navigate('feedback')}>
          Feedback geben
        </button>
      </>
    );
  }

  if (outcome.status === 'no_weather') {
    return (
      <>
        {head}
        <h2 className="verdict switch">{CHECK_NO_WEATHER}</h2>
        <span className="small">
          <strong>{suggestionTitle(outcome.chosen)}</strong> ({DAY_LABEL[outcome.chosen.day]}) –{' '}
          {outcome.weatherAt ? `die letzte Prognose ist von ${formatClock(outcome.weatherAt)} und damit zu alt.` : 'es ist keine Prognose geladen.'} Ohne aktuelles Wetter sagt die
          App nicht, ob der Plan hält.
        </span>
        {outcome.error && <Notice tone="warn">{outcome.error}</Notice>}
        <button type="button" className="btn btn-primary" onClick={reload}>
          Neu prüfen
        </button>
        <button type="button" className="btn" onClick={() => navigate('detail', { id: outcome.chosen.id })}>
          Plan öffnen <Icon name="next" size={16} />
        </button>
      </>
    );
  }

  if (outcome.status === 'hut') return <HutCheckView head={head} outcome={outcome} reload={reload} />;

  const { chosen, result, weather, plan } = outcome;
  const riskMissing = result.status === 'switch' && result.reason === CHECK_REASON.riskMissing;
  const weatherNote = <WeatherNote weather={weather} />;

  if (result.status === 'holds') {
    const p = result.plan;
    const dep = departure(p);
    return (
      <>
        {head}
        <h2 className="verdict">{CHECK_HOLDS}</h2>
        <div className="card">
          <span className="overline-sm">
            {p.activityLabel} · {DAY_LABEL[p.day]}
          </span>
          <span className="card-title">{suggestionTitle(p)}</span>
          <span className="card-text">
            Prognose stabil{p.risk.color ? `, weiter ${p.risk.color === 'green' ? 'grün' : p.risk.color === 'orange' ? 'orange' : 'rot'}` : ''}.
            {dep !== undefined ? ` Abfahrt ${formatTime(dep)}.` : ''}
          </span>
        </div>
        <RiskBlock risk={p.risk} />
        {weatherNote}
        <button type="button" className="btn btn-dark" onClick={() => navigate('detail', { id: chosen.id })}>
          Plan öffnen <Icon name="next" size={16} />
        </button>
        <button type="button" className="back-link" onClick={reload}>
          Neu prüfen
        </button>
      </>
    );
  }

  const adopt = async () => {
    if (!result.alternative) return;
    await adoptAlternative(db, plan.weekend, result.alternative);
    showToast('Plan B ist jetzt dein Plan.');
    navigate('detail', { id: result.alternative.id });
  };

  return (
    <>
      {head}
      <h2 className="verdict switch">{CHECK_SWITCH}</h2>
      <span className="small">
        <strong>{suggestionTitle(chosen)}</strong> ({DAY_LABEL[chosen.day]}) – Grund: {result.reason}
      </span>
      {riskMissing && (
        <Notice tone="warn">
          Ohne Risikofarbe von heute bleibt die Tour gesperrt. Die App berechnet sie aus dem SLF-Bulletin – prüfe neu, sobald es geladen ist (Internet nötig).
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="btn" onClick={reload}>
              Neu prüfen
            </button>
          </div>
        </Notice>
      )}
      {weatherNote}
      {result.alternative ? (
        <>
          <SuggestionCard s={result.alternative} replaces={chosen} linked={false} />
          <button type="button" className="btn btn-primary" onClick={() => void adopt()}>
            Plan B übernehmen
          </button>
        </>
      ) : (
        <Notice>
          {morning ? 'Heute passt ab jetzt keine Alternative mehr.' : `Für ${DAY_LABEL[chosen.day]} passt gerade keine Alternative.`} Vielleicht ist es ein Ruhetag.
        </Notice>
      )}
      {!riskMissing && (
        <button type="button" className="back-link" onClick={reload}>
          Neu prüfen
        </button>
      )}
    </>
  );
}

/** Not everything could be loaded anew (the plan's own forecast is current, see runEveningCheck). */
function WeatherNote({ weather }: { weather: WeatherMeta }) {
  if (!weather.error) return null;
  return (
    <Notice tone="warn">
      {weather.fetchedAt ? `Teilweise mit gespeichertem Wetter gerechnet (ältestes von ${formatClock(weather.fetchedAt)}).` : 'Keine aktuellen Wetterdaten.'} {weather.error}
    </Notice>
  );
}

/** Sonntags-Check of a two-day plan: the tour holds, or skip it (and how the way down looks). */
function HutCheckView({ head, outcome, reload }: { head: ReactNode; outcome: Extract<EveningCheckOutcome, { status: 'hut' }>; reload: () => void }) {
  const { chosen, result, weather } = outcome;
  const weatherNote = <WeatherNote weather={weather} />;
  const start = chosen.schedule.find((i) => i.time >= 24 * 60 && i.kind === 'ascent') ?? chosen.schedule.find((i) => i.time >= 24 * 60 && i.kind === 'descent');
  if (result.status === 'holds') {
    return (
      <>
        {head}
        <h2 className="verdict">{HUT_CHECK.holds}</h2>
        <div className="card">
          <span className="overline-sm">{chosen.overnight?.hutName}</span>
          <span className="card-title">{suggestionTitle(chosen)}</span>
          {start && <span className="card-text">Start ab Hütte {formatTime(start.time)}.</span>}
        </div>
        <RiskBlock risk={result.risk} />
        {weatherNote}
        <button type="button" className="btn btn-dark" onClick={() => navigate('detail', { id: chosen.id })}>
          Plan öffnen <Icon name="next" size={16} />
        </button>
        <button type="button" className="back-link" onClick={reload}>
          Neu prüfen
        </button>
      </>
    );
  }
  return (
    <>
      {head}
      <h2 className="verdict switch">{HUT_CHECK.skip}</h2>
      <span className="small">
        <strong>{chosen.overnight?.tourName?.split(' – ')[0] ?? suggestionTitle(chosen)}</strong> am Sonntag – Grund: {result.reason}
      </span>
      {result.risk && <RiskBlock risk={result.risk} />}
      <Notice tone={result.descent === 'fits' ? 'info' : 'warn'}>
        {result.descent === 'fits' ? HUT_CHECK.descentFits : result.descent === 'above' ? HUT_CHECK.descentAbove : HUT_CHECK.descentUnknown}
      </Notice>
      {result.descentRisk && (
        <>
          <span className="overline-sm">Abstieg: {chosen.overnight?.approachName}</span>
          <RiskBlock risk={result.descentRisk} />
        </>
      )}
      {weatherNote}
      <button type="button" className="btn" onClick={reload}>
        Neu prüfen
      </button>
    </>
  );
}
