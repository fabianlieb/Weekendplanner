// «Dein Plan»: the chosen plan on top of the weekend screen, with the evening check built in.
import { useState } from 'react';
import { getDb, type WeekendPlan } from '../../data/db';
import type { Candidate, PlanB, Suggestion } from '../../engine/types';
import { CHECK_HOLDS, CHECK_NAME, HUT_CHECK } from '../../engine/texts';
import { addDays, formatTime, zurichMinutes } from '../../engine/util';
import { RiskBadge, showToast } from '../components';
import { planDays } from '../format';
import { googleMapsUrl, navigationTarget } from '../geo';
import { CalendarButton } from './CalendarButton';
import { CardPicture, usePlaceMedia } from '../media';
import { cardDay, cardKind, cardStats, cardTitle, seedOf } from '../cardFacts';
import { StatRow } from './SuggestionCard';
import { ResortLine } from './ResortReport';
import { ACTIVITY_KIND, PlaceSymbolIcon } from '../placeSymbols';
import { ShareButton, useShareLink } from './ShareButton';
import { tourReportText, whatsappUrl } from '../tourReport';
import { navigate } from '../router';
import { WeatherChips } from '../WeatherChips';
import { completePlan, unchoosePlan } from '../../data/repositories';
import { isHutCheckTime } from '../../data/planner';
import { LightLine } from './LightLine';
import { Icon } from '../icons';

/** From this hour on the day before, the evening check is the main action. */
const CHECK_FROM_HOUR = 16;
/** On the day itself the morning check is offered from this hour until an hour after departure (else until noon). */
const MORNING_FROM_HOUR = 4;
/** Two-day plan: the Sonntags-Check is offered on Sunday until this hour. */
const HUT_CHECK_UNTIL_HOUR = 11;

export function PlanCard({
  plan,
  chosen,
  candidate,
  today,
  hour,
  onRemoved,
}: {
  plan: WeekendPlan;
  chosen: Suggestion | PlanB;
  candidate: Candidate | undefined;
  today: string;
  hour: number;
  /** Called after «Plan entfernen». */
  onRemoved?: () => void;
}) {
  // Two taps: «Plan entfernen» → «Entfernen» (no system dialog).
  const [confirming, setConfirming] = useState(false);
  const complete = async () => {
    await completePlan(getDb(), plan.weekend);
    showToast('Tour abgeschlossen und im Tourenbuch eingetragen.');
    onRemoved?.();
  };
  const remove = async () => {
    await unchoosePlan(getDb(), plan.weekend);
    showToast('Plan entfernt.');
    setConfirming(false);
    onRemoved?.();
  };
  const { image, candidate: place, loading } = usePlaceMedia(chosen.candidateId);
  const shareLink = useShareLink(chosen, candidate);
  const departure = chosen.schedule[0];
  const back = chosen.schedule.at(-1);
  // A two-day plan is «today» on both days and over only after the second.
  const lastDate = chosen.overnight?.returnDate ?? chosen.date;
  const isToday = chosen.date === today || lastDate === today;
  const isTomorrow = chosen.date === addDays(today, 1);
  const past = lastDate < today;
  // Two-day plan: from Saturday evening (bulletin for Sunday) until Sunday morning the Sonntags-Check.
  const hutTime = isHutCheckTime(chosen, today, hour * 60) && (today !== lastDate || hour < HUT_CHECK_UNTIL_HOUR);
  const checkToday = [...plan.checks].reverse().find((c) => c.date === today && (hutTime ? c.kind === 'hut' : c.kind !== 'hut'));
  const morningTime = !hutTime && chosen.date === today && hour >= MORNING_FROM_HOUR && (departure ? hour * 60 <= departure.time + 60 : hour < 12);
  const checkTime = (isTomorrow && hour >= CHECK_FROM_HOUR) || morningTime || hutTime;
  const nav = candidate ? navigationTarget(candidate) : undefined;
  const navUrl = nav ? googleMapsUrl(chosen.travel.mode === 'transit' && candidate ? candidate.valley : nav.point, chosen.travel.mode) : undefined;
  const badge = chosen.risk.applies ? (chosen.risk.color ? undefined : chosen.risk.signposted ? 'signalisiert' : 'unbekannt') : undefined;

  return (
    <section className="plan-card" aria-label="Dein Plan">
      <button type="button" className="plan-title" onClick={() => navigate('detail', { id: chosen.id })} aria-label={`Dein Plan: ${chosen.candidateName}. Plan öffnen`}>
        <CardPicture
          image={image}
          loading={loading}
          activity={chosen.activity}
          seed={seedOf(chosen.candidateId)}
          overnight={!!chosen.overnight}
          evening={chosen.slot === 'evening'}
          className="card-hero plan-hero"
        >
          <span className="hero-chip hero-day">{isToday ? 'HEUTE' : isTomorrow ? 'MORGEN' : cardDay(chosen)}</span>
          {chosen.risk.applies && (
            <span className="hero-chip hero-risk">
              <RiskBadge {...(chosen.risk.color ? { color: chosen.risk.color } : {})} {...(badge ? { text: badge } : {})} />
            </span>
          )}
        </CardPicture>
        <span className="overline">Dein Plan · {planDays(chosen)}</span>
        <span className="card-title">
          <PlaceSymbolIcon kind={ACTIVITY_KIND[chosen.activity]} size={32} label={chosen.activityLabel} />
          <span className="card-title-text">
            <span className="card-name">{cardTitle(chosen).title}</span>
            <span className="card-kind">
              {cardKind(chosen, candidate ?? place)}
              {chosen.photo ? ' · mit Fotostopp' : ''}
            </span>
          </span>
        </span>
        <StatRow stats={cardStats(chosen, candidate ?? place)} />
      </button>
      {chosen.weather && <WeatherChips w={chosen.weather} activity={chosen.activity} slot={chosen.slot} />}
      {chosen.activity === 'ski' && <ResortLine candidate={candidate ?? place} saved={chosen.resort} />}
      {departure && back && (
        <span className="small icon-line">
          <Icon name={chosen.travel.mode === 'transit' ? 'train' : 'car'} />
          <strong>Abfahrt {formatTime(departure.time)}</strong> ab {chosen.travel.startPointName} · zurück {back.time >= 24 * 60 ? 'So ' : ''}
          {formatTime(back.time)}
        </span>
      )}
      {chosen.risk.applies && chosen.risk.freshnessNote && <span className="tiny muted">{chosen.risk.freshnessNote}</span>}
      {isToday && <LightLine s={chosen} candidate={candidate} now={zurichMinutes(new Date(), chosen.date)} />}

      {isToday && (
        <button type="button" className="btn btn-sos" onClick={() => navigate('sos')}>
          <Icon name="call" size={18} /> Notfall: Rega 1414 · Position
        </button>
      )}

      {!past && checkToday && (
        <div className={`check-status${checkToday.status === 'switch' ? ' switch' : ''}`}>
          <strong>{checkToday.status === 'holds' ? (checkToday.kind === 'hut' ? HUT_CHECK.holds : CHECK_HOLDS) : checkToday.kind === 'hut' ? HUT_CHECK.skip : 'Wechsel auf Plan B empfohlen'}</strong>
          {checkToday.reason && <span className="small"> {checkToday.reason}</span>}
        </div>
      )}

      {(isToday || past) && (
        <button type="button" className="btn btn-done" onClick={() => void complete()}>
          <Icon name="check" size={20} /> Tour abschliessen
        </button>
      )}

      <div className="row">
        {past ? (
          <button type="button" className="btn btn-primary grow" onClick={() => navigate('feedback')}>
            Wie war es? Feedback geben
          </button>
        ) : checkTime && !checkToday ? (
          <button type="button" className="btn btn-primary grow" onClick={() => navigate('check')}>
            {hutTime ? CHECK_NAME.hut : morningTime ? CHECK_NAME.morning : CHECK_NAME.evening} machen
          </button>
        ) : (
          <button type="button" className="btn btn-dark grow" onClick={() => navigate(checkToday ? 'check' : 'detail', checkToday ? {} : { id: chosen.id })}>
            {checkToday ? 'Check ansehen' : 'Plan öffnen'}
          </button>
        )}
        <CalendarButton s={chosen} candidate={candidate} />
        <ShareButton s={chosen} candidate={candidate} />
        {navUrl && (
          <a className="btn btn-icon" href={navUrl} target="_blank" rel="noreferrer" aria-label={`Navigation mit Google Maps: ${nav?.label ?? 'Ziel'}`} title="Navigation (Google Maps)">
            <Icon name="pin" size={24} />
          </a>
        )}
      </div>
      {!past && (isToday || isTomorrow) && chosen.activity === 'ski_tour' && (
        <a className="link-quiet" href={whatsappUrl(tourReportText(chosen, candidate, shareLink))} target="_blank" rel="noreferrer">
          Tourenmeldung per WhatsApp schicken
        </a>
      )}
      {!past &&
        (confirming ? (
          <div className="remove-confirm">
            <span className="small">Plan wirklich entfernen? Die Vorschläge bleiben, du kannst einen anderen wählen.</span>
            <div className="row">
              <button type="button" className="btn btn-danger grow" onClick={() => void remove()}>
                Entfernen
              </button>
              <button type="button" className="btn grow" onClick={() => setConfirming(false)}>
                Abbrechen
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="link-quiet" onClick={() => setConfirming(true)}>
            Plan entfernen
          </button>
        ))}
    </section>
  );
}
