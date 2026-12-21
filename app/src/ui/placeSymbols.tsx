// Sport symbols: a filled disc per sport with a solid pictogram. The only drawing of a sport in the
// app: places map and legend, list rows, titles of suggestions and the plan, Tourenbuch.
// Solid shapes (not thin lines), because the map shows them at 13 px.
import type { Activity, CandidateKind } from '../engine/types';

/** The symbol of an activity (same as its kind of place). */
export const ACTIVITY_KIND: Record<Activity, CandidateKind> = { ski: 'ski_resort', ski_tour: 'ski_tour', snowshoe: 'snowshoe_trail', photo: 'photo_spot' };

export interface PlaceSymbol {
  /** Disc colour. */
  fill: string;
  /** Pictogram and ring colour. */
  ink: string;
  /** Solid part: SVG path data, 24×24 box, even-odd (inner shapes are cut out). */
  solid: string;
  /** Thick line part (limbs, skis), SVG path data in the same box. */
  line?: string;
}

/** Width of the line part in the 24×24 box. */
export const SYMBOL_LINE = 2.8;
/** Size of the pictogram's box compared to the disc's diameter. */
export const SYMBOL_SCALE = 0.68;

export const PLACE_SYMBOL: Record<CandidateKind, PlaceSymbol> = {
  // Two summits
  ski_tour: { fill: '#D52B1E', ink: '#FFFFFF', solid: 'M9.5 3.5 14.3 11.6 16.3 8.8 24 20.5H0z' },
  // A pair of snowshoes, one step apart: frame with the gaps in front of and behind the binding
  snowshoe_trail: {
    fill: '#111111',
    ink: '#FFFFFF',
    solid:
      'M6.6 4c2.6 0 4.1 2 4.1 5v7.5L8 23H5.2l-2.7-6.5V9c0-3 1.5-5 4.1-5zM4.7 9.3h3.8v2.2H4.7zM4.7 14h3.8v2.2H4.7z' +
      'M17.4 1c2.6 0 4.1 2 4.1 5v7.5L18.8 20H16l-2.7-6.5V6c0-3 1.5-5 4.1-5zM15.5 6.3h3.8v2.2h-3.8zM15.5 11h3.8v2.2h-3.8z',
  },
  // Skier on the way down
  ski_resort: {
    fill: '#5E5E5E',
    ink: '#FFFFFF',
    solid: 'M18.6 4.6a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0z',
    line: 'M2.5 14.5 20.5 21.5M12.8 9 8 12.2l5.3 2.3-1.3 3.3M12.8 9l3.7 3.2h4',
  },
  // Camera
  photo_spot: {
    fill: '#FFFFFF',
    ink: '#111111',
    solid: 'M2 7h5l1.7-3h6.6L17 7h5v13H2zM12 9a4.3 4.3 0 1 0 0 8.6A4.3 4.3 0 0 0 12 9zM12 11.2a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z',
  },
};

/** The symbol as an SVG. */
export function PlaceSymbolIcon({ kind, size = 18, label }: { kind: CandidateKind; size?: number; label?: string }) {
  const s = PLACE_SYMBOL[kind];
  return (
    <svg className="place-symbol" width={size} height={size} viewBox="0 0 24 24" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <circle cx="12" cy="12" r={kind === 'photo_spot' ? 11.3 : 12} fill={s.fill} stroke={kind === 'photo_spot' ? s.ink : 'none'} strokeWidth="1.4" />
      <g transform={`translate(12 12) scale(${SYMBOL_SCALE}) translate(-12 -12)`}>
        <path d={s.solid} fill={s.ink} fillRule="evenodd" />
        {s.line && <path d={s.line} fill="none" stroke={s.ink} strokeWidth={SYMBOL_LINE} strokeLinejoin="round" />}
      </g>
    </svg>
  );
}
