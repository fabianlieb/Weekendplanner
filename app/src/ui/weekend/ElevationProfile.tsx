// Elevation profile under the GPS track (swisstopo height model), with the estimated snow depth
// below it (SLF stations around the route). Nothing without data.
import { getDb } from '../../data/db';
import { loadProfile, profileStats, type ProfilePoint } from '../../data/elevation';
import { loadSnow, SLF_URL } from '../../data/snow';
import type { Track } from '../../data/tracks';
import { snowAlong, type SnowAlong } from '../../engine/snowProfile';
import type { Candidate } from '../../engine/types';
import { zurichToday } from '../../engine/util';
import { useAsync } from '../components';

const W = 320;
const H = 120;
const L = 34;
const R = 8;
const T = 8;
const B = 20;

const thousands = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");

/** Height of the snow strip below the profile. */
const SH = 30;

const depthText = (d: number | undefined) => (d === undefined ? undefined : d === 0 ? 'kein Schnee' : `ca. ${d} cm`);

/** Snow strip with the same distance axis as the profile: bar height = estimated depth. */
function SnowStrip({ points, snow, x }: { points: readonly ProfilePoint[]; snow: SnowAlong; x: (d: number) => number }) {
  const max = Math.max(...snow.depths.map((d) => d ?? 0));
  const bars: { x0: number; x1: number; h: number }[] = [];
  points.forEach(([d], i) => {
    const depth = snow.depths[i];
    if (!depth) return;
    const prev = points[i - 1]?.[0] ?? d;
    const next = points[i + 1]?.[0] ?? d;
    bars.push({ x0: x((prev + d) / 2), x1: x((d + next) / 2), h: (depth / max) * (SH - 8) });
  });
  return (
    <svg viewBox={`0 0 ${W} ${SH}`} aria-hidden="true">
      {bars.map((b, i) => (
        <rect key={i} x={b.x0} y={SH - 2 - b.h} width={Math.max(0.6, b.x1 - b.x0 + 0.3)} height={b.h} className="snow-bar" />
      ))}
      <line x1={L} x2={W - R} y1={SH - 2} y2={SH - 2} className="profile-axis" />
      {max > 0 && (
        <text x={L - 4} y={10} textAnchor="end" className="profile-label">
          {max} cm
        </text>
      )}
    </svg>
  );
}

/** «Schnee geschätzt: Start ca. 30 cm · höchster Punkt ca. 70 cm · Ende ca. 40 cm». */
export function snowSummary(points: readonly ProfilePoint[], snow: SnowAlong): string | undefined {
  const top = points.reduce((best, p, i) => (p[1] > points[best]![1] ? i : best), 0);
  const last = points.length - 1;
  const parts = [
    ['Start', 0],
    ['höchster Punkt', top],
    ['Ende', last],
  ]
    .filter(([, i], k, all) => k === 0 || i !== all[k - 1]![1])
    .map(([label, i]) => {
      const t = depthText(snow.depths[i as number]);
      return t ? `${label} ${t}` : undefined;
    })
    .filter(Boolean);
  return parts.length ? `Schnee geschätzt: ${parts.join(' · ')}` : undefined;
}

export function ProfileChart({ points, snow }: { points: readonly ProfilePoint[]; snow?: SnowAlong }) {
  const s = profileStats(points);
  const span = Math.max(50, s.max - s.min);
  const lo = s.min - span * 0.08;
  const hi = s.max + span * 0.08;
  const total = points.at(-1)![0] || 1;
  const x = (d: number) => L + (d / total) * (W - L - R);
  const y = (h: number) => T + ((hi - h) / (hi - lo)) * (H - T - B);
  const line = points.map(([d, h]) => `${x(d).toFixed(1)},${y(h).toFixed(1)}`).join(' ');
  const area = `${x(0)},${H - B} ${line} ${x(total)},${H - B}`;
  return (
    <figure className="profile-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Höhenprofil: ${s.lengthKm} km, Aufstieg ${s.ascent} m, höchster Punkt ${s.max} m`}>
        <polygon points={area} className="profile-area" />
        <polyline points={line} className="profile-line" />
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="profile-axis" />
        <text x={L - 4} y={y(s.max) + 3} textAnchor="end" className="profile-label">
          {thousands(s.max)}
        </text>
        <text x={L - 4} y={y(s.min) + 3} textAnchor="end" className="profile-label">
          {thousands(s.min)}
        </text>
        <text x={L} y={H - 6} className="profile-label">
          0
        </text>
        <text x={W - R} y={H - 6} textAnchor="end" className="profile-label">
          {String(s.lengthKm).replace('.', ',')} km
        </text>
        <circle cx={x(s.maxAt)} cy={y(s.max)} r="3.5" className="profile-top" />
      </svg>
      {snow && snow.depths.some((d) => d) && <SnowStrip points={points} snow={snow} x={x} />}
      <figcaption className="small">
        Aufstieg {thousands(s.ascent)} m · Abstieg {thousands(s.descent)} m · höchster Punkt {thousands(s.max)} m · {String(s.lengthKm).replace('.', ',')} km
      </figcaption>
      {snow && snowSummary(points, snow) && (
        <>
          <span className="small">{snowSummary(points, snow)}</span>
          <span className="tiny muted">
            Richtwert aus den{' '}
            <a href={SLF_URL} target="_blank" rel="noreferrer">
              SLF
            </a>
            -Messstationen {snow.stations
              .slice(0, 3)
              .map((st) => `${st.name} ${thousands(st.elevation)} m (${st.depthCm} cm)`)
              .join(', ')}
            {snow.stations.length > 3 ? ` und ${snow.stations.length - 3} weiteren` : ''}, auf 10 cm gerundet – lokal oft sehr verschieden.
          </span>
        </>
      )}
    </figure>
  );
}

/** Loads (or takes from the cache) the profile of the route and shows it; nothing without data. */
export function ElevationProfile({ id, track, candidate }: { id: string; track: Track; candidate?: Pick<Candidate, 'valley' | 'summit'> }) {
  // «:from-start»: profiles from before the lines were oriented from the start are not reused.
  const { data } = useAsync(async (): Promise<{ points?: ProfilePoint[]; snow?: SnowAlong }> => {
    const points = await loadProfile(getDb(), `${id}:from-start`, track.lines);
    if (!points || !candidate) return points ? { points } : {};
    const centre = { lat: (candidate.valley.lat + candidate.summit.lat) / 2, lon: (candidate.valley.lon + candidate.summit.lon) / 2 };
    const data = await loadSnow(getDb());
    const snow = data ? snowAlong(points, centre, data.stations, zurichToday()) : undefined;
    return { points, ...(snow ? { snow } : {}) };
  }, [id]);
  if (!data?.points || data.points.length < 2) return null;
  return <ProfileChart points={data.points} {...(data.snow ? { snow: data.snow } : {})} />;
}
