// Read-only view of a plan someone shared by link. Nothing is stored on this device.
import { useEffect, useMemo, useState } from 'react';
import { formatTime } from '../../engine/util';
import { Notice, PageHead, Section } from '../components';
import { googleMapsUrl, swisstopoUrl } from '../geo';
import { NavigateIcon } from '../icons';
import { decodeSharedPlan, type SharedPlan } from '../share';
import { decodeCompact } from '../shareCompact';
import { buildGpx, decodeLine } from '../../data/tracks';
import type { Candidate } from '../../engine/types';
import { RouteSection } from './RouteSection';

/** A stand-in place for the route section: the catalogue line by reference, or the simplified own line. */
export function sharedRouteCandidate(p: SharedPlan): Candidate | undefined {
  const r = p.route;
  if (!r || (!r.track && !r.line)) return undefined;
  const at = r.summit ?? p.nav;
  if (!at) return undefined;
  const point = { lat: at.lat, lon: at.lon, elevation: 0 };
  const base = {
    id: `shared:${r.track?.featureId ?? r.line?.slice(0, 24) ?? 'route'}`,
    name: p.name,
    kind: 'ski_tour' as const,
    valley: point,
    summit: point,
    durationHours: 1,
    travelMinutes: {},
    done: false,
    active: true,
  };
  if (r.track) return { ...base, track: r.track, source: r.track.layer.includes('astra') ? 'ASTRA/SchweizMobil' : 'swisstopo/SAC' };
  const line = decodeLine(r.line ?? '');
  return line.length > 1 ? { ...base, gpx: buildGpx(p.name, { lines: [line], source: 'gpx' }) } : undefined;
}

function SharedRoute({ p }: { p: SharedPlan }) {
  const c = useMemo(() => sharedRouteCandidate(p), [p]);
  return c ? <RouteSection candidate={c} /> : null;
}
import { RiskBlock } from './RiskBlock';

/** Short links #s=… (compact, maybe compressed) and old links #p=… (full plan). */
async function readHash(): Promise<SharedPlan | undefined> {
  const short = window.location.hash.match(/[#&]s=([A-Za-z0-9_-]+)/);
  if (short) return decodeCompact(short[1]);
  const m = window.location.hash.match(/[#&]p=([A-Za-z0-9_-]+)/);
  return decodeSharedPlan(m?.[1]);
}

export function SharedView() {
  const [p, setP] = useState<SharedPlan | undefined | 'loading'>('loading');
  useEffect(() => {
    const on = () => void readHash().then(setP);
    on();
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  if (p === 'loading') return null;
  if (!p) {
    return (
      <>
        <PageHead overline="Geteilter Plan" title="Link nicht lesbar" lead="Der Link ist unvollständig. Bitte nochmals schicken lassen." />
      </>
    );
  }

  return (
    <>
      <PageHead overline={`Geteilter Plan · ${p.activityLabel} · ${p.dayLabel}`} title={p.name} {...(p.region ? { lead: p.region } : {})} />
      <Notice>Jemand hat diesen Plan mit dir geteilt. Er wird auf deinem Gerät nicht gespeichert.</Notice>

      <RiskBlock risk={p.risk} />

      <div className="stack-sm">
        {p.weather && <strong className="card-weather">{p.weather}</strong>}
        <span className="small">{p.reasons.join(' ')}</span>
        {p.photo && <span className="small">Fotospot {p.photo}</span>}
      </div>

      <Section title="Zeitplan">
        <ol className="schedule">
          {p.schedule.map((i) => (
            <li key={`${i.time}-${i.label}`}>
              <span className="time">{formatTime(i.time)}</span>
              <span>{i.label}</span>
            </li>
          ))}
        </ol>
      </Section>

      <SharedRoute p={p} />

      {p.packing.length > 0 && (
        <details className="more">
          <summary>Packliste · {p.packing.length}</summary>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {p.packing.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </details>
      )}

      {p.nav && (
        <div className="row">
          <a className="btn btn-dark grow" href={googleMapsUrl(p.nav)} target="_blank" rel="noreferrer">
            <NavigateIcon /> Navigation: {p.nav.label}
          </a>
          <a className="btn" href={swisstopoUrl(p.nav)} target="_blank" rel="noreferrer">
            Karte
          </a>
        </div>
      )}
    </>
  );
}
