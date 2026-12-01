// Map of all places in the list (catalogue + own), filtered like the list below it.
// Leaflet is loaded only with this view (code split). ~3800 points: drawn on one canvas.
// A tap picks the places within a finger's reach (the dots are too small to hit exactly)
// and lists it (and others right there) as large buttons to their pages.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Candidate, CandidateKind } from '../../engine/types';

const WINTER = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe-winter/default/current/3857/{z}/{x}/{y}.jpeg';
const SWITZERLAND: L.LatLngBoundsExpression = [
  [45.82, 5.96],
  [47.81, 10.49],
];
/** A tap selects the nearest place within this many pixels (about a fingertip). */
const TAP_RADIUS_PX = 24;
/** The map section survives going to a place and back (per browser tab). */
const VIEW_KEY = 'places-map-view';

/** Dot colours per kind (Swiss Style palette); photo spots are white with a dark ring. */
export const KIND_DOT: Record<CandidateKind, { fill: string; stroke: string }> = {
  ski_tour: { fill: '#D52B1E', stroke: '#FFFFFF' },
  snowshoe_trail: { fill: '#111111', stroke: '#FFFFFF' },
  ski_resort: { fill: '#5E5E5E', stroke: '#FFFFFF' },
  photo_spot: { fill: '#FFFFFF', stroke: '#111111' },
};

/**
 * Canvas renderer that skips a redraw once the map is gone. Leaflet can leave a scheduled redraw
 * behind (a direct redraw clears its handle), which then fails after leaving the page.
 */
const SafeCanvas: new (options?: L.RendererOptions) => L.Canvas = L.Canvas.extend({
  _redraw(this: { _ctx?: CanvasRenderingContext2D }) {
    if (this._ctx) (L.Canvas.prototype as unknown as { _redraw: () => void })._redraw.call(this);
  },
});

export interface MapRow {
  c: Candidate;
  own: boolean;
  /** Text under the name in the popup. */
  meta: string;
}

interface SavedView {
  lat: number;
  lon: number;
  zoom: number;
  /** Filter the section belongs to; another filter fits the map to its hits again. */
  fitKey: string;
}

function readView(): SavedView | undefined {
  try {
    const raw = sessionStorage.getItem(VIEW_KEY);
    return raw ? (JSON.parse(raw) as SavedView) : undefined;
  } catch {
    return undefined;
  }
}

function saveView(v: SavedView): void {
  try {
    sessionStorage.setItem(VIEW_KEY, JSON.stringify(v));
  } catch {
    // private mode: the map just starts on the whole country
  }
}

/** Most places listed in one popup (several routes often share a summit). */
const POPUP_MAX = 6;

/** One button per place: name, facts, «Zur Tour ›». */
function placeButton(row: MapRow, onOpen: (row: MapRow) => void): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'map-popup-link';
  const h = document.createElement('strong');
  h.textContent = row.c.name;
  const m = document.createElement('span');
  m.textContent = row.own ? `Eigener Ort · ${row.meta}` : row.meta;
  const go = document.createElement('span');
  go.className = 'map-popup-go';
  go.textContent = row.own ? 'Bearbeiten ›' : row.c.kind === 'ski_tour' ? 'Zur Tour ›' : 'Details ›';
  b.append(h, m, go);
  b.onclick = () => onOpen(row);
  return b;
}

function popup(rows: readonly MapRow[], more: number, onOpen: (row: MapRow) => void): HTMLElement {
  const el = document.createElement('div');
  el.className = 'map-popup map-popup-list';
  for (const r of rows) el.append(placeButton(r, onOpen));
  if (more > 0) {
    const t = document.createElement('span');
    t.className = 'map-popup-more';
    t.textContent = `+ ${more} weitere – näher heranzoomen`;
    el.append(t);
  }
  return el;
}

export function CatalogMap({ rows, fitKey, onOpen }: { rows: readonly MapRow[]; fitKey: string; onOpen: (row: MapRow) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | undefined>(undefined);
  const layer = useRef<L.LayerGroup | undefined>(undefined);
  const current = useRef({ rows, fitKey, onOpen });
  current.current = { rows, fitKey, onOpen };
  /** The filter the map was last fitted to. */
  const fitted = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { preferCanvas: true, renderer: new SafeCanvas({ padding: 0.3 }), zoomControl: true, attributionControl: true, maxBounds: [[45.2, 5.2], [48.3, 11.2]] });
    m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
    L.tileLayer(WINTER, { maxZoom: 18, minZoom: 7, attribution: '© swisstopo' }).addTo(m);
    // Back from a place: the same section as before (if the filter is the same).
    const saved = readView();
    if (saved && saved.fitKey === current.current.fitKey) {
      m.setView([saved.lat, saved.lon], saved.zoom, { animate: false });
      fitted.current = saved.fitKey;
    } else {
      m.fitBounds(SWITZERLAND, { padding: [4, 4], animate: false });
    }
    m.on('moveend', () => {
      const c = m.getCenter();
      saveView({ lat: c.lat, lon: c.lng, zoom: m.getZoom(), fitKey: fitted.current ?? '' });
    });
    // Tap: the nearest place within reach.
    m.on('click', (e: L.LeafletMouseEvent) => {
      const near = current.current.rows
        .map((row) => ({ row, d: m.latLngToContainerPoint([row.c.summit.lat, row.c.summit.lon]).distanceTo(e.containerPoint) }))
        .filter((x) => x.d <= TAP_RADIUS_PX)
        .sort((a, b) => a.d - b.d);
      const first = near[0]?.row;
      if (!first) return;
      L.popup({ offset: [0, -4], closeButton: false, autoPanPadding: [16, 16], maxHeight: 320 })
        .setLatLng([first.c.summit.lat, first.c.summit.lon])
        .setContent(popup(near.slice(0, POPUP_MAX).map((x) => x.row), near.length - POPUP_MAX, (r) => current.current.onOpen(r)))
        .openOn(m);
    });
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    return () => {
      m.remove();
      map.current = undefined;
      layer.current = undefined;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    // A new search or filter: zoom to the hits (narrow) or the whole country. Starring a place
    // (same filter) keeps the section.
    if (fitted.current !== fitKey) {
      fitted.current = fitKey;
      const hits = rows.map((r): L.LatLngTuple => [r.c.summit.lat, r.c.summit.lon]);
      if (hits.length > 0 && hits.length <= 60) m.fitBounds(L.latLngBounds(hits), { padding: [28, 28], maxZoom: 12, animate: false });
      else m.fitBounds(SWITZERLAND, { padding: [4, 4], animate: false });
    }
    m.closePopup();
    g.clearLayers();
    // Starred and own places on top and larger. Taps are handled by the map (nearest place).
    const ordered = [...rows].sort((a, b) => Number(!!a.c.favorite || a.own) - Number(!!b.c.favorite || b.own));
    for (const row of ordered) {
      const { c } = row;
      const dot = KIND_DOT[c.kind];
      const big = !!c.favorite || row.own;
      L.circleMarker([c.summit.lat, c.summit.lon], {
        interactive: false,
        radius: big ? 7 : 4,
        color: c.favorite ? '#D52B1E' : dot.stroke,
        weight: big ? 2.5 : 1,
        fillColor: dot.fill,
        fillOpacity: 1,
      }).addTo(g);
    }
  }, [rows, fitKey]);

  return <div ref={box} className="catalog-map" role="region" aria-label="Karte aller Orte. Tippe auf einen Punkt, um den Ort zu öffnen." />;
}
