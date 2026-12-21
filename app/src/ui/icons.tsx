// The one symbol set of the app (no emojis, no icon font). Rules, so everything looks alike:
// - 24×24 grid, drawing between 3 and 21, straight lines with sharp corners like the buttons;
// - the same line weight on screen at every size (see `weight`), so small symbols do not look thin;
// - at most one accent per symbol: `--icon-accent` (red where the context sets it, e.g. the active
//   tab and the icon buttons), otherwise the text colour.
// Sports have their own filled symbols, see placeSymbols.tsx.
import type { ReactNode } from 'react';

const A = 'var(--icon-accent, currentColor)';
/** Accent as a filled shape without outline. */
const solid = { fill: A, stroke: 'none' };
/** Detail as a filled shape in the text colour. */
const ink = { fill: 'currentColor', stroke: 'none' };

const MAP = <path d="M3 6 9 4l6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />;

const PATHS = {
  // --- Navigation and pages
  weekend: (
    <>
      <path d="M2 19.5 9 8l4.2 6.9 2.3-3.4 6.5 8z" />
      <circle cx="17.5" cy="6" r="2.4" {...solid} />
    </>
  ),
  mapPin: (
    <>
      {MAP}
      <circle cx="12" cy="11.5" r="1.9" {...solid} />
    </>
  ),
  list: (
    <>
      <path d="M8.5 6H21M8.5 12H21M8.5 18H21" />
      <path d="M3 4.7h2.6v2.6H3z" {...solid} />
      <path d="M3 10.7h2.6v2.6H3zM3 16.7h2.6v2.6H3z" {...ink} />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="7.5" r="4" />
      <path d="M4 21v-1.5a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5V21" stroke={A} />
    </>
  ),
  book: (
    <>
      <path d="M12 6.2C9.5 4.7 6.5 4.2 3 4.5v14c3.5-.3 6.5.2 9 1.7 2.5-1.5 5.5-2 9-1.7v-14c-3.5-.3-6.5.2-9 1.7zM12 6.2v14" />
      <path d="M15 4.3h3.6v7.2l-1.8-1.5-1.8 1.5z" {...solid} />
    </>
  ),
  sliders: (
    <>
      <path d="M3 6h3.5M10.5 6H21M3 12h10.5M17.5 12H21M3 18h5.5M12.5 18H21" />
      <circle cx="8.5" cy="6" r="2" />
      <circle cx="15.5" cy="12" r="2.2" fill={A} stroke={A} />
      <circle cx="10.5" cy="18" r="2" />
    </>
  ),

  // --- Actions
  calendarPlus: (
    <>
      <path d="M3 5.5h18v15H3zM3 10h18M8 3v4.5M16 3v4.5" />
      <path d="M12 12.3v6M9 15.3h6" stroke={A} />
    </>
  ),
  pin: (
    <>
      <path d="M12 21.3C9 18 5.5 14 5.5 9.7a6.5 6.5 0 0 1 13 0c0 4.3-3.5 8.3-6.5 11.6z" />
      <circle cx="12" cy="9.7" r="2.3" {...solid} />
    </>
  ),
  topo: (
    <>
      <path d="M3 3h18v18H3z" />
      <path d="M6.5 14.2c0-4.2 2.3-7.7 5.5-7.7s5.5 2.7 5.5 6-2.5 5-5.5 5-5.5-.8-5.5-3.3z" />
      <circle cx="12.2" cy="11.8" r="2" {...solid} />
    </>
  ),
  refresh: <path d="M19.5 12.5a7.5 7.5 0 1 1-2.2-5.8l2.2 2.3M19.5 4v5h-5" />,
  share: (
    <>
      <path d="M8 10H5v10.5h14V10h-3" />
      <path d="M12 15V3.5M7.8 7.7 12 3.5l4.2 4.2" stroke={A} />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6.2" />
      <circle cx="12" cy="7.8" r="1.2" {...solid} />
    </>
  ),
  plus: <path d="M12 4v16M4 12h16" />,
  star: <path d="m12 3.3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z" />,
  starFilled: <path d="m12 3.3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor" />,
  back: <path d="M15.5 4.5 8 12l7.5 7.5" />,
  next: <path d="M8.5 4.5 16 12l-7.5 7.5" />,
  check: <path d="M4 12.5 9.5 18 20 6.5" />,
  call: <path d="M4 4h5l1.7 4.6-2.6 2c1.1 2.3 3 4.2 5.3 5.3l2-2.6L20 15v5h-2C10.3 20 4 13.7 4 6z" />,

  // --- Weather and light
  temp: (
    <>
      <path d="M9.8 13.8V5.2a2.2 2.2 0 0 1 4.4 0v8.6a4.2 4.2 0 1 1-4.4 0z" />
      <circle cx="12" cy="17.3" r="1.7" {...solid} />
    </>
  ),
  wind: <path d="M3 9h11a2.8 2.8 0 1 0-2.8-2.8M3 13.5h15a2.8 2.8 0 1 1-2.8 2.8M3 18h7.5" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  cloud: <path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.75 5.75 0 0 0 6.6 11.3 3.62 3.62 0 0 0 7 18.5z" />,
  snow: <path d="M12 2.5v19M3.8 7.25l16.4 9.5M20.2 7.25l-16.4 9.5M9 4.5l3 2.7 3-2.7M9 19.5l3-2.7 3 2.7" />,
  moon: <path d="M20 14.3A8.5 8.5 0 1 1 9.7 4 7 7 0 0 0 20 14.3z" />,
  rain: <path d="M12 3c2.5 3.3 6 7.5 6 11.5a6 6 0 0 1-12 0C6 10.5 9.5 6.3 12 3z" />,
  fog: <path d="M3 7.5h13M7 12h14M3 16.5h13" />,
  sunrise: <path d="M2.5 19h19M6.3 19a5.7 5.7 0 0 1 11.4 0M12 10.5V3.5M8.8 6.7 12 3.5l3.2 3.2M3.5 12.5l2 1.5M20.5 12.5l-2 1.5" />,
  sunset: <path d="M2.5 19h19M6.3 19a5.7 5.7 0 0 1 11.4 0M12 3v7M8.8 6.8 12 10l3.2-3.2M3.5 12.5l2 1.5M20.5 12.5l-2 1.5" />,

  // --- Schedule
  car: (
    <>
      <path d="M5 17H3v-4.5l3-1L8.5 7h7l2.5 4.5 3 1V17h-2M9.5 17h5M6 11.5h12" />
      <circle cx="7.25" cy="17" r="2.1" />
      <circle cx="16.75" cy="17" r="2.1" />
    </>
  ),
  train: (
    <>
      <path d="M6 3h12v14H6zM6 10h12M8.5 17 6 21.5M15.5 17l2.5 4.5" />
      <path d="M8 12.5h2v2H8zM14 12.5h2v2h-2z" {...ink} />
    </>
  ),
  home: <path d="M2.5 12 12 4l9.5 8M5.5 9.7V20h13V9.7M10 20v-6h4v6" />,
  hut: (
    <>
      <path d="M2.5 13.5 12 6.5l9.5 7M5.5 11.5V20.5h13v-9M10 20.5V15h4v5.5M12 6.5V2" />
      <path d="M12 2h5v3h-5z" {...solid} />
    </>
  ),
  lift: <path d="M3 5.8l18-3.3M12 4.2V9M6 9h12v11H6zM6 14.5h12M12 9v5.5" />,
  up: <path d="M4.5 19.5 18.5 5.5M9 5h10v10" />,
  down: <path d="M4.5 4.5l14 14M19 9v10H9" />,
  flag: <path d="M6 21.5V3.5h13L15.5 8l3.5 4.5H6" />,
  summit: (
    <>
      <path d="M2.5 20.5 12 8l9.5 12.5zM12 8V2.5" />
      <path d="M12 2.5h5.5L16 4.5l1.5 2H12z" {...solid} />
    </>
  ),
  camera: (
    <>
      <path d="M3 7.5h4.7L9.2 5h5.6l1.5 2.5H21v12H3z" />
      <circle cx="12" cy="13.2" r="3.5" />
    </>
  ),

  // --- Packing list
  ski: <path d="M5.5 21V7c0-2.3.6-4 2-4s2 1.7 2 4v14zM14.5 21V7c0-2.3.6-4 2-4s2 1.7 2 4v14zM5.5 13.5h4M14.5 13.5h4" />,
  skins: <path d="M8.5 21V8c0-3 1.2-5 3.5-5s3.5 2 3.5 5v13zM8.5 11l7-3M8.5 15.5l7-3M8.5 20l7-3" />,
  crampon: <path d="M3.5 6.5h17v6h-17zM3.5 12.5V19M9.2 12.5V19M14.8 12.5V19M20.5 12.5V19" />,
  poles: <path d="M7.5 5.5v16M16.5 5.5v16M5.5 3.5h4v3h-4zM14.5 3.5h4v3h-4zM5 18h5M14 18h5" />,
  beacon: (
    <>
      <path d="M6.5 7.5h11v14h-11zM9.5 11h5v3.5h-5zM8 4.5a6 6 0 0 1 8 0" />
      <circle cx="12" cy="18" r="1.2" {...ink} />
    </>
  ),
  probe: <path d="M12 6.5v15M9.5 11.5h5M9.5 16.5h5M9.5 2.5h5v4h-5z" />,
  shovel: <path d="M12 3v10M8.5 3h7M7 13h10v4l-5 4.5L7 17z" />,
  helmet: <path d="M3.5 16.5V15a8.5 8.5 0 0 1 17 0v1.5zM6.5 16.5l2 4.5h4M12 6.5v4.5" />,
  goggles: <path d="M3.5 8h17v8.5h-5.3L12 13.5l-3.2 3H3.5zM3.5 11H1M20.5 11H23" />,
  glove: <path d="M8.5 17.5c0-2.3-3.7-3.5-4.2-5.7-.3-1.8 1.7-2.6 3-1.2l1.7 1.9V7a4.25 4.25 0 0 1 8.5 0v14.5h-9zM8.5 17.5h9" />,
  jacket: <path d="M8.5 3.5 3.5 7v10h4v4h9v-4h4V7l-5-3.5L12 7zM12 7v14M7.5 11v6M16.5 11v6" />,
  boot: <path d="M6.5 3h7v8.5l7 3.2v6h-15V13zM5.5 17.2h15M10 7.2h3.5" />,
  snowshoe: <path d="M12 2.5c3.6 0 5 3.5 5 7.8 0 4.5-2.3 8.2-3.6 11.2h-2.8C9.3 18.5 7 14.8 7 10.3c0-4.3 1.4-7.8 5-7.8zM7 9h10M8 14.5h8M12 9v5.5" />,
  ticket: <path d="M3 6.5h18V10a2 2 0 0 0 0 4v3.5H3V14a2 2 0 0 0 0-4zM15 6.5V9M15 10.8v2.4M15 15v2.5" />,
  tripod: <path d="M7.5 3h9v5.5h-9zM12 8.5v13M12 12 6 21.5M12 12l6 9.5" />,
  battery: (
    <>
      <path d="M2.5 7.5h17v9h-17zM21.7 10v4" />
      <path d="M5.5 10.5h3v3h-3zM10 10.5h3v3h-3z" {...ink} />
    </>
  ),
  card: <path d="M6 3h8.5L18 6.5V21H6zM9.5 6v4M13 6v4" />,
  heat: <path d="M7 20.5c-3-3.5 2-5.5-.5-8.5S8.5 7 6.5 3.5M12.5 20.5c-3-3.5 2-5.5-.5-8.5S14 7 12 3.5M18 20.5c-3-3.5 2-5.5-.5-8.5s2-5 0-8.5" />,
  phone: <path d="M6.5 2.5h11v19h-11zM10 18.3h4" />,
  firstaid: (
    <>
      <path d="M3 7.5h18v13H3zM8.5 7.5V4h7v3.5" />
      <path d="M12 10.5v7M8.5 14h7" stroke={A} />
    </>
  ),
  bottle: <path d="M9 2.5h6V6H9zM9 6 7.5 8.5v13h9v-13L15 6M7.5 13h9" />,
  food: <path d="M12 8c-2-2-7-1.5-7 4.2 0 4.3 3 8.3 5 8.3 1 0 1.3-.5 2-.5s1 .5 2 .5c2 0 5-4 5-8.3C19 6.5 14 6 12 8zM12 8c0-2.5 1.3-4.3 3.8-5" />,
  lamp: <path d="M3 8h7v8H3zM10 9.5l3-2v9l-3-2M16 12h5M15.8 7.8l4-2.3M15.8 16.2l4 2.3" />,
  map: MAP,
  dot: <path d="M10.2 10.2h3.6v3.6h-3.6z" {...ink} />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export const ICON_NAMES = Object.keys(PATHS) as IconName[];

/** Line weight on screen in px: 1.4 for small symbols next to text, up to 1.75 for buttons. */
function weight(size: number): number {
  return size <= 18 ? 1.4 : size < 24 ? 1.6 : 1.75;
}

/** Decorative next to its text; with `title` it carries the meaning itself. */
export function Icon({ name, size = 16, title }: { name: IconName; size?: number; title?: string }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={Math.round(((weight(size) * 24) / size) * 100) / 100}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      strokeMiterlimit="3"
      {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}
    >
      {title && <title>{title}</title>}
      {PATHS[name]}
    </svg>
  );
}
