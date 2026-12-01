// Sport symbols: a filled disc per kind with a pictogram. Used on the places map, its legend and
// in front of the titles of suggestions and the plan, so the sport is clear at a glance.
// Paths in a 24×24 box, drawn as lines (canvas on the map, SVG in the legend).
import type { Activity, CandidateKind } from '../engine/types';

/** The symbol of an activity (same as its kind of place). */
export const ACTIVITY_KIND: Record<Activity, CandidateKind> = { ski: 'ski_resort', ski_tour: 'ski_tour', snowshoe: 'snowshoe_trail', photo: 'photo_spot' };

export interface PlaceSymbol {
  /** Disc colour. */
  fill: string;
  /** Pictogram and ring colour. */
  ink: string;
  /** SVG path data, 24×24 box. */
  path: string;
}

export const PLACE_SYMBOL: Record<CandidateKind, PlaceSymbol> = {
  // Summit with the ascent
  ski_tour: { fill: '#D52B1E', ink: '#FFFFFF', path: 'M4 18.5 12 6l8 12.5M9.5 14.5h5' },
  // Snowshoe: frame and binding
  snowshoe_trail: { fill: '#111111', ink: '#FFFFFF', path: 'M12 3.5c3 0 4.8 3.8 4.8 8.5s-1.8 8.5-4.8 8.5-4.8-3.8-4.8-8.5S9 3.5 12 3.5zM7.8 10h8.4M7.8 14h8.4' },
  // Cable car: rope and cabin
  ski_resort: { fill: '#5E5E5E', ink: '#FFFFFF', path: 'M3 6.5l18 3M12 8v3.5M7.5 11.5h9v7h-9zM7.5 15h9' },
  // Camera
  photo_spot: { fill: '#FFFFFF', ink: '#111111', path: 'M3.5 8.5h3.5l1.5-2.5h7l1.5 2.5h3.5v10h-17zM15 13.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
};

/** Same symbol as an SVG, for the legend. */
export function PlaceSymbolIcon({ kind, size = 18, label }: { kind: CandidateKind; size?: number; label?: string }) {
  const s = PLACE_SYMBOL[kind];
  return (
    <svg className="place-symbol" width={size} height={size} viewBox="0 0 24 24" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <circle cx="12" cy="12" r="11.5" fill={s.fill} stroke={kind === 'photo_spot' ? '#111111' : 'none'} strokeWidth="1" />
      <g transform="translate(12 12) scale(0.62) translate(-12 -12)">
        <path d={s.path} fill="none" stroke={s.ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
