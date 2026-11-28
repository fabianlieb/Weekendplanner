// Elevation profile under the GPS track (swisstopo height model). Nothing without data.
import { getDb } from '../../data/db';
import { loadProfile, profileStats, type ProfilePoint } from '../../data/elevation';
import type { Track } from '../../data/tracks';
import { useAsync } from '../components';

const W = 320;
const H = 120;
const L = 34;
const R = 8;
const T = 8;
const B = 20;

const thousands = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");

export function ProfileChart({ points }: { points: readonly ProfilePoint[] }) {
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
      <figcaption className="small">
        Aufstieg {thousands(s.ascent)} m · Abstieg {thousands(s.descent)} m · höchster Punkt {thousands(s.max)} m · {String(s.lengthKm).replace('.', ',')} km
      </figcaption>
    </figure>
  );
}

/** Loads (or takes from the cache) the profile of the route and shows it; nothing without data. */
export function ElevationProfile({ id, track }: { id: string; track: Track }) {
  // «:from-start»: profiles from before the lines were oriented from the start are not reused.
  const { data } = useAsync(() => loadProfile(getDb(), `${id}:from-start`, track.lines), [id]);
  if (!data || data.length < 2) return null;
  return <ProfileChart points={data} />;
}
