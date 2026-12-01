// Drawn picture for places without a photo: a flat winter scene per sport (Swiss Style palette,
// no gradients). The seed (from the place id) varies sky and mountains, so cards do not look alike.
import type { Activity } from '../engine/types';

const W = 358;
const H = 196;

const SKIES = ['#CFDDE8', '#DCE6EE', '#BFD3E3', '#1F3F78'] as const;
const EVENING_SKY = '#F1DCC8';
const SNOW = '#F4F7F9';
const SNOW_SHADE = '#E3E9EE';
const ROCK = '#8FA4B6';
const ROCK_DARK = '#5E7487';
const FOREST = '#2F3B35';
const LAKE = '#9CC3DA';

function trees(points: readonly [number, number, number][]): string {
  return points.map(([x, y, h]) => `M${x} ${y} l${h * 0.32} ${-h} l${h * 0.32} ${h} Z`).join(' ');
}

const INK = '#111111';
const JACKET = '#D52B1E';
const line = { fill: 'none', stroke: INK, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

/** Snowshoe hiker walking right, feet at (x, y): poles, red jacket, snowshoes. */
function SnowshoeHiker({ x, y }: { x: number; y: number }) {
  return (
    <g aria-hidden="true" transform={`translate(${x} ${y}) scale(1.25) translate(${-x} ${-y})`}>
      <path d={`M${x - 1} ${y - 15} L${x - 7} ${y - 1} M${x - 1} ${y - 15} L${x + 6} ${y - 2}`} {...line} />
      <path d={`M${x - 2} ${y - 27} L${x - 1} ${y - 15}`} {...line} stroke={JACKET} strokeWidth="5" />
      <rect x={x - 8} y={y - 28} width="5" height="8" fill={INK} />
      <circle cx={x - 1} cy={y - 32} r="3.4" fill={INK} />
      <path d={`M${x - 1} ${y - 24} L${x + 6} ${y - 18} L${x + 10} ${y} M${x - 2} ${y - 24} L${x - 7} ${y - 17} L${x - 11} ${y}`} {...line} strokeWidth="1.6" />
      <ellipse cx={x - 7} cy={y} rx="4.5" ry="1.6" fill={INK} />
      <ellipse cx={x + 6} cy={y - 1} rx="4.5" ry="1.6" fill={INK} />
    </g>
  );
}

/** Ski tourer going up to the right on skins, feet at (x, y), skis along the slope. */
function SkiTourer({ x, y }: { x: number; y: number }) {
  return (
    <g aria-hidden="true" transform={`translate(${x} ${y}) scale(1.25) translate(${-x} ${-y})`}>
      <path d={`M${x - 14} ${y + 3} L${x + 14} ${y - 5}`} {...line} strokeWidth="2" />
      <path d={`M${x} ${y - 15} L${x - 5} ${y - 1} M${x} ${y - 15} L${x + 5} ${y - 3}`} {...line} />
      <path d={`M${x - 1} ${y - 27} L${x} ${y - 15}`} {...line} stroke={JACKET} strokeWidth="5" />
      <rect x={x - 7} y={y - 28} width="5" height="9" fill={INK} />
      <circle cx={x} cy={y - 32} r="3.4" fill={INK} />
      <path d={`M${x} ${y - 24} L${x + 7} ${y - 19} L${x + 11} ${y - 4} M${x - 1} ${y - 24} L${x - 6} ${y - 17} L${x - 10} ${y + 1}`} {...line} strokeWidth="1.6" />
    </g>
  );
}

/** Skier downhill to the left, crouched, feet at (x, y). */
function Skier({ x, y }: { x: number; y: number }) {
  return (
    <g aria-hidden="true" transform={`translate(${x} ${y}) scale(1.25) translate(${-x} ${-y})`}>
      <path d={`M${x - 16} ${y + 3} L${x + 12} ${y - 3}`} {...line} strokeWidth="2" />
      <path d={`M${x + 2} ${y - 13} L${x + 6} ${y - 6} L${x} ${y} M${x + 2} ${y - 13} L${x - 3} ${y - 6} L${x - 6} ${y - 1}`} {...line} />
      <path d={`M${x - 3} ${y - 24} L${x + 2} ${y - 13}`} {...line} stroke={JACKET} strokeWidth="5" />
      <circle cx={x - 5} cy={y - 28} r="3.4" fill={INK} />
      <path d={`M${x - 2} ${y - 21} L${x - 10} ${y - 15} L${x - 18} ${y - 2}`} {...line} strokeWidth="1.6" />
    </g>
  );
}

/** Photographer behind a camera on a tripod, feet at (x, y), looking left. */
function Photographer({ x, y }: { x: number; y: number }) {
  return (
    <g aria-hidden="true" transform={`translate(${x} ${y}) scale(1.25) translate(${-x} ${-y})`}>
      <path d={`M${x - 14} ${y - 16} L${x - 19} ${y} M${x - 14} ${y - 16} L${x - 14} ${y} M${x - 14} ${y - 16} L${x - 9} ${y}`} {...line} strokeWidth="1.6" />
      <rect x={x - 19} y={y - 22} width="10" height="7" fill={INK} />
      <path d={`M${x} ${y - 15} L${x - 3} ${y} M${x} ${y - 15} L${x + 4} ${y}`} {...line} />
      <path d={`M${x} ${y - 27} L${x} ${y - 15}`} {...line} stroke={JACKET} strokeWidth="5" />
      <circle cx={x - 1} cy={y - 32} r="3.4" fill={INK} />
      <path d={`M${x} ${y - 24} L${x - 9} ${y - 19}`} {...line} strokeWidth="1.6" />
    </g>
  );
}

export function PlaceIllustration({ activity, seed, overnight = false, evening = false }: { activity: Activity; seed: number; overnight?: boolean; evening?: boolean }) {
  const sky = activity === 'photo' && evening ? EVENING_SKY : SKIES[seed % SKIES.length]!;
  const dark = sky === '#1F3F78';
  const dx = (seed % 61) - 30;
  const lift = (seed >> 3) % 24;
  const range = `M0 ${120 - lift / 2} L${70 + dx} ${62 + lift / 2} L${120 + dx} ${96} L${190 + dx} ${34 + lift} L${262 + dx} ${92} L${310 + dx} ${70} L${W} ${98} L${W} ${H} L0 ${H} Z`;
  const cap = `M${190 + dx} ${34 + lift} L${214 + dx} ${54 + lift} L${200 + dx} ${58 + lift} L${186 + dx} ${50 + lift} L${172 + dx} ${60 + lift} Z`;
  const ground = `M0 150 L80 ${118 + lift / 3} L170 140 L260 ${112 + lift / 2} L${W} 138 L${W} ${H} L0 ${H} Z`;
  const label = { ski: 'Skigebiet', ski_tour: 'Skitour', snowshoe: 'Schneeschuhwanderung', photo: 'Fotospot' }[activity];

  return (
    <svg className="illustration" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`Illustration: ${label} (kein Foto vorhanden)`}>
      <rect width={W} height={H} fill={sky} />
      {activity === 'photo' && <circle cx={evening ? 92 + dx : 270 + dx} cy={evening ? 74 : 52} r="14" fill="#D52B1E" />}
      <path d={range} fill={dark ? ROCK_DARK : ROCK} />
      <path d={cap} fill={SNOW} />

      {activity === 'photo' ? (
        <>
          <path d={`M0 128 L${W} 128 L${W} ${H} L0 ${H} Z`} fill={LAKE} />
          <path d={`M${120 + dx} 128 L${190 + dx} ${222 - lift} L${262 + dx} 128 Z`} fill={ROCK} opacity="0.45" />
          <path d={`M0 172 L${W} 160 L${W} ${H} L0 ${H} Z`} fill={SNOW} />
          <path d={trees([[24, 172, 22], [42, 174, 16], [314, 162, 24], [330, 164, 16]])} fill={FOREST} />
          <Photographer x={274} y={166} />
        </>
      ) : (
        <path d={ground} fill={SNOW} />
      )}

      {activity === 'ski_tour' && (
        <>
          {/* the ascent track, zigzag up the slope */}
          <path d={`M60 190 L120 170 L84 156 L150 142 L118 128 L${178 + dx / 2} 112`} fill="none" stroke={FOREST} strokeWidth="1.6" strokeDasharray="3 4" opacity="0.55" />
          <path d={trees([[30, 152, 18], [44, 154, 14], [300, 144, 20], [314, 146, 14]])} fill={FOREST} />
          <SkiTourer x={130} y={146} />
        </>
      )}

      {activity === 'snowshoe' && (
        <>
          <path d={`M0 160 C70 140 140 150 210 136 S310 128 ${W} 134 L${W} ${H} L0 ${H} Z`} fill={SNOW_SHADE} />
          <path
            d={trees([
              [18, 146, 26],
              [36, 150, 20],
              [54, 144, 28],
              [230, 136, 24],
              [250, 140, 30],
              [272, 134, 22],
              [292, 138, 28],
              [316, 132, 20],
            ])}
            fill={FOREST}
          />
          <path d="M90 196 C120 176 150 172 190 160" fill="none" stroke={FOREST} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" opacity="0.6" />
          <SnowshoeHiker x={198} y={160} />
        </>
      )}

      {activity === 'ski' && (
        <>
          <path d={`M120 196 L${168 + dx / 3} 118 L${182 + dx / 3} 118 L240 196 Z`} fill={SNOW_SHADE} />
          {/* chairlift: rope and pylons */}
          <path d={`M40 176 L${300 + dx / 2} 96`} fill="none" stroke={FOREST} strokeWidth="1.4" />
          <path d={`M80 164 v18 M150 142 v18 M220 120 v18`} fill="none" stroke={FOREST} strokeWidth="2.4" />
          <path d={trees([[20, 160, 18], [320, 146, 20], [336, 148, 14]])} fill={FOREST} />
          <Skier x={194} y={168} />
        </>
      )}

      {overnight && (
        <g>
          <path d={`M${232 + dx} 120 l14 -12 l14 12 v12 h-28 Z`} fill={SNOW} stroke={FOREST} strokeWidth="1.6" strokeLinejoin="round" />
          <path d={`M${242 + dx} 132 v-7 h8 v7`} fill="none" stroke={FOREST} strokeWidth="1.4" />
        </g>
      )}
    </svg>
  );
}
