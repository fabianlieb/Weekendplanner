// Map of all places in the list (catalogue + own), filtered like the list below it.
// Leaflet is loaded only with this view (code split). ~3800 points: sport symbols drawn on one canvas.
// A tap picks the places within a finger's reach (the symbols are too small to hit exactly)
// and lists it (and others right there) as large buttons to their pages.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Candidate, CandidateKind } from '../../engine/types';
import { PLACE_SYMBOL, SYMBOL_LINE, SYMBOL_SCALE } from '../placeSymbols';

const WINTER = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe-winter/default/current/3857/{z}/{x}/{y}.jpeg';
const SWITZERLAND: L.LatLngBoundsExpression = [
  [45.82, 5.96],
  [47.81, 10.49],
];
/** A tap selects the nearest place within this many pixels (about a fingertip). */
const TAP_RADIUS_PX = 24;
/** The map section survives going to a place and back (per browser tab). */
const VIEW_KEY = 'places-map-view';

/** Disc radius of a place symbol; starred and own places are larger. */
const SYMBOL_RADIUS = 6.5;
const SYMBOL_RADIUS_BIG = 8.5;

interface SymbolLayer {
  _point: L.Point;
  _radius: number;
  _empty(): boolean;
  options: { kind: CandidateKind; ring?: string; ringWeight?: number };
}

const pictograms = new Map<CandidateKind, { solid: Path2D; line?: Path2D }>();
const pictogram = (kind: CandidateKind) => {
  let p = pictograms.get(kind);
  if (!p) {
    const { solid, line } = PLACE_SYMBOL[kind];
    pictograms.set(kind, (p = { solid: new Path2D(solid), ...(line ? { line: new Path2D(line) } : {}) }));
  }
  return p;
};

/**
 * Canvas renderer for the place symbols (a disc with a pictogram, see placeSymbols). It also skips
 * a redraw once the map is gone: Leaflet can leave a scheduled redraw behind (a direct redraw
 * clears its handle), which then fails after leaving the page.
 */
const SymbolCanvas: new (options?: L.RendererOptions) => L.Canvas = L.Canvas.extend({
  _redraw(this: { _ctx?: CanvasRenderingContext2D }) {
    if (this._ctx) (L.Canvas.prototype as unknown as { _redraw: () => void })._redraw.call(this);
  },
  _updateSymbol(this: { _drawing?: boolean; _ctx?: CanvasRenderingContext2D }, layer: SymbolLayer) {
    const ctx = this._ctx;
    if (!this._drawing || !ctx || layer._empty()) return;
    const { x, y } = layer._point;
    const r = layer._radius;
    const { kind, ring, ringWeight } = layer.options;
    const sym = PLACE_SYMBOL[kind];
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = sym.fill;
    ctx.fill();
    ctx.lineWidth = ringWeight ?? 1;
    ctx.strokeStyle = ring ?? (kind === 'photo_spot' ? '#111111' : '#FFFFFF');
    ctx.stroke();
    const k = (r * 2 * SYMBOL_SCALE) / 24;
    ctx.translate(x - 12 * k, y - 12 * k);
    ctx.scale(k, k);
    const { solid, line } = pictogram(kind);
    ctx.fillStyle = sym.ink;
    ctx.fill(solid, 'evenodd');
    if (line) {
      ctx.lineWidth = SYMBOL_LINE;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = sym.ink;
      ctx.stroke(line);
    }
    ctx.restore();
  },
});

/** A circle marker drawn as a place symbol. */
const SymbolMarker = L.CircleMarker.extend({
  _updatePath(this: { _renderer: { _updateSymbol(l: unknown): void } }) {
    this._renderer._updateSymbol(this);
  },
}) as unknown as new (latlng: L.LatLngExpression, options: L.CircleMarkerOptions & SymbolLayer['options']) => L.CircleMarker;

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

/** One button per place: name, facts, «Zur Tour». */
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
  go.textContent = row.own ? 'Bearbeiten' : row.c.kind === 'ski_tour' ? 'Zur Tour' : 'Details';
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
    const m = L.map(box.current, { preferCanvas: true, renderer: new SymbolCanvas({ padding: 0.3 }), zoomControl: true, attributionControl: true, maxBounds: [[45.2, 5.2], [48.3, 11.2]] });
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
      const big = !!c.favorite || row.own;
      new SymbolMarker([c.summit.lat, c.summit.lon], {
        interactive: false,
        kind: c.kind,
        radius: big ? SYMBOL_RADIUS_BIG : SYMBOL_RADIUS,
        ...(c.favorite ? { ring: '#D52B1E', ringWeight: 2.5 } : row.own ? { ring: '#111111', ringWeight: 2.5 } : {}),
      }).addTo(g);
    }
  }, [rows, fitKey]);

  return <div ref={box} className="catalog-map" role="region" aria-label="Karte aller Orte. Tippe auf einen Punkt, um den Ort zu öffnen." />;
}
