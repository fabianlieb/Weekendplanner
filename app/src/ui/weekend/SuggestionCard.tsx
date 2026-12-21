import type { PlanB, RiskInfo, Suggestion } from '../../engine/types';
import { formatTime } from '../../engine/util';
import { DAY_LABEL, DAY_SHORT } from '../../engine/texts';
import { RiskBadge } from '../components';
import { formatDuration } from '../format';
import { navigate } from '../router';
import { CardPicture, usePlaceMedia } from '../media';
import { ACTIVITY_KIND, PlaceSymbolIcon } from '../placeSymbols';
import { WeatherChips } from '../WeatherChips';
import { ResortLine } from './ResortReport';
import { cardDay, cardKind, cardStats, cardTitle, seedOf, type CardStat } from '../cardFacts';
import { durationText } from '../title';
import { Icon } from '../icons';

function riskShort(r: RiskInfo): string | undefined {
  if (!r.applies) return undefined;
  if (r.color) return { green: 'grün · gering', orange: 'orange · erhöht', red: 'rot · hoch' }[r.color];
  return r.signposted ? 'signalisiert' : undefined;
}

export function travelText(s: Suggestion): string {
  return `${formatDuration(s.travel.minutes)}${s.travel.estimated ? ' (geschätzt)' : ''} ab ${s.travel.startPointName}`;
}

/** Three key figures side by side: big value, small label. */
export function StatRow({ stats }: { stats: readonly CardStat[] }) {
  return (
    <span className="kf-row">
      {stats.map((st) => (
        <span key={st.label} className="kf">
          <span className="kf-value">{st.value}</span>
          <span className="kf-label">{st.label}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * Suggestion card, variant «Bild oben»: wide picture with day and risk on it, sport symbol and short
 * title, key figures, weather, reasoning. Plan B is a compact row. The whole card opens the detail plan.
 */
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
  const { title } = cardTitle(s);
  const badge = riskShort(s.risk);
  const reason = planB && 'planBReason' in s ? s.planBReason : undefined;
  const insteadOf = replaces && replaces.activity === s.activity ? replaces.candidateName : (replaces?.activityLabel ?? 'Vorschlag 1');
  const stats = cardStats(s, candidate);
  const symbol = (size: number) => <PlaceSymbolIcon kind={ACTIVITY_KIND[s.activity]} size={size} label={s.activityLabel} />;
  const picture = (className?: string) => (
    <CardPicture
      image={image}
      loading={loading}
      activity={s.activity}
      seed={seedOf(s.candidateId)}
      overnight={!!s.overnight}
      evening={s.slot === 'evening'}
      {...(className ? { className } : {})}
    >
      {!className && <span className="hero-chip hero-day">{cardDay(s)}</span>}
      {!className && badge && (
        <span className="hero-chip hero-risk">
          <RiskBadge {...(s.risk.color ? { color: s.risk.color } : {})} text={badge} />
        </span>
      )}
    </CardPicture>
  );

  const body = planB ? (
    <>
      {picture('row-picture')}
      <span className="row-text">
        <span className="row-title">
          {symbol(22)}
          <span>{title}</span>
        </span>
        <span className="row-facts">
          {[s.overnight ? 'Sa–So' : DAY_SHORT[s.day], durationText(s), ...stats.slice(1).map((st) => st.value)].filter(Boolean).join(' · ')}
        </span>
        <span className="row-note">
          {badge && <RiskBadge {...(s.risk.color ? { color: s.risk.color } : {})} text={badge} />} {reason ? `Statt ${insteadOf}, ${reason}.` : s.reasons.join(' ')}
        </span>
      </span>
      {linked && (
        <span className="row-arrow">
          <Icon name="next" size={18} />
        </span>
      )}
    </>
  ) : (
    <>
      {picture()}
      <span className="card-body">
        <span className="card-title">
          {symbol(28)}
          <span className="card-title-text">
            <span className="card-name">{title}</span>
            <span className="card-kind">
              {cardKind(s, candidate)}
              {s.isNew && <span className="accent"> · neu</span>}
              {s.newArea && <span className="accent"> · neue Region: {s.newArea}</span>}
            </span>
          </span>
        </span>
        <StatRow stats={stats} />
        {s.weather && <WeatherChips w={s.weather} activity={s.activity} slot={s.slot} />}
        {s.activity === 'ski' && <ResortLine candidate={candidate} saved={s.resort} />}
        {s.snowQuality && (
          <span className="small icon-line">
            <Icon name="snow" size={16} />
            <span>{s.snowQuality.text}</span>
          </span>
        )}
        <span className="card-text muted">{s.reasons.join(' ')}</span>
        {s.photo && (
          <span className="card-meta">
            Fotostopp {s.photo.spotName} {formatTime(s.photo.time)}
          </span>
        )}
      </span>
    </>
  );

  const cls = planB ? 'card suggestion-row planb' : 'card suggestion';
  const label = `${planB ? 'Plan B: ' : ''}${s.candidateName}, ${DAY_LABEL[s.day]}, ${s.activityLabel}. Details öffnen`;
  if (!linked) return <div className={cls}>{body}</div>;
  return (
    <button type="button" className={cls} onClick={() => navigate('detail', { id: s.id })} aria-label={label}>
      {body}
    </button>
  );
}
