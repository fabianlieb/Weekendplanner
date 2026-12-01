import { MiniIcon } from '../miniIcons';
import type { PlanB, RiskInfo, Suggestion } from '../../engine/types';
import { formatTime } from '../../engine/util';
import { DAY_LABEL, DAY_SHORT } from '../../engine/texts';
import { RiskBadge } from '../components';
import { formatDuration } from '../format';
import { navigate } from '../router';
import { PlaceThumb, usePlaceMedia } from '../media';
import { ACTIVITY_KIND, PlaceSymbolIcon } from '../placeSymbols';
import { hasTrack } from '../../data/tracks';
import { WeatherChips } from '../WeatherChips';
import { durationText, suggestionTitle } from '../title';

function riskShort(r: RiskInfo): string | undefined {
  if (!r.applies) return undefined;
  if (r.color) return { green: 'grün · gering', orange: 'orange · erhöht', red: 'rot · hoch' }[r.color];
  return r.signposted ? 'signalisiert' : undefined;
}

export function travelText(s: Suggestion): string {
  return `${formatDuration(s.travel.minutes)}${s.travel.estimated ? ' (geschätzt)' : ''} ab ${s.travel.startPointName}`;
}

/** Compact suggestion card: name, day · activity, weather, reasoning, travel. The whole card opens the detail plan. */
export function SuggestionCard({
  s,
  planB = false,
  replaces,
  linked = true,
}: {
  s: Suggestion | PlanB;
  planB?: boolean;
  /** The suggestion Plan B replaces. */
  replaces?: Suggestion;
  /** false: not clickable (e.g. an alternative not yet stored). */
  linked?: boolean;
}) {
  const { candidate, image, loading } = usePlaceMedia(s.candidateId);
  const meta = [travelText(s)];
  if (s.photo) meta.push(`Foto ${s.photo.spotName} ${formatTime(s.photo.time)}`);
  if (s.priceChf !== undefined) meta.push(`CHF ${s.priceChf}`);
  const badge = riskShort(s.risk);
  const reason = planB && 'planBReason' in s ? s.planBReason : undefined;
  const insteadOf = replaces && replaces.activity === s.activity ? replaces.candidateName : (replaces?.activityLabel ?? 'Vorschlag 1');

  const body = (
    <>
      <span className="card-head">
        <span className="card-head-text">
          <span className="card-top">
            <span className="card-title">
              <PlaceSymbolIcon kind={ACTIVITY_KIND[s.activity]} size={28} label={s.activityLabel} />
              <span className="card-title-text">{suggestionTitle(s)}</span>
            </span>
            {badge && <RiskBadge {...(s.risk.color ? { color: s.risk.color } : {})} text={badge} />}
          </span>
          <span className="card-sub">
            {planB && <span className="tag planb">Plan B</span>}
            {[s.overnight ? (planB ? 'Sa–So' : 'Samstag–Sonntag') : planB ? DAY_SHORT[s.day] : DAY_LABEL[s.day], durationText(s), s.photo ? 'mit Fotostopp' : undefined].filter(Boolean).join(' · ')}
            {!planB && s.isNew && <span className="accent"> · neu</span>}
            {s.newArea && <span className="tag gps">Neue Region: {s.newArea}</span>}
            {hasTrack(candidate) && <span className="tag gps">GPS-Track</span>}
          </span>
        </span>
        <PlaceThumb image={image} point={candidate?.summit} loading={loading} />
      </span>
      {s.weather && <WeatherChips w={s.weather} activity={s.activity} slot={s.slot} />}
      {s.snowQuality && (
        <span className="small icon-line">
          <MiniIcon name="snow" size={14} />
          <span>{s.snowQuality.text}</span>
        </span>
      )}
      <span className="card-text">{reason ? `Statt ${insteadOf}, ${reason}.` : s.reasons.join(' ')}</span>
      <span className="card-meta">
        {meta.join(' · ')}
        {linked && <span aria-hidden="true"> ›</span>}
      </span>
    </>
  );
  if (!linked) return <div className="card suggestion">{body}</div>;
  return (
    <button
      type="button"
      className="card suggestion"
      onClick={() => navigate('detail', { id: s.id })}
      aria-label={`${s.candidateName}, ${DAY_LABEL[s.day]}, ${s.activityLabel}. Details öffnen`}
    >
      {body}
    </button>
  );
}
