// Map of all places in the list (catalogue + own), filtered like the list below it.
// Leaflet is loaded only with this view (code split). ~3600 points: drawn on one canvas.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Candidate, CandidateKind } from '../../engine/types';

const WINTER = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe-winter/default/current/3857/{z}/{x}/{y}.jpeg';
const SWITZERLAND: L.LatLngBoundsExpression = [
  [45.82, 5.96],
  [47.81, 10.49],
];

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

function popup(row: MapRow, onOpen: (row: MapRow) => void): HTMLElement {
  const el = document.createElement('div');
  el.className = 'map-popup';
  const h = document.createElement('strong');
  h.textContent = row.c.name;
  const m = document.createElement('span');
  m.textContent = row.own ? `Eigener Ort · ${row.meta}` : row.meta;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn';
  b.textContent = row.own ? 'Bearbeiten' : 'Details';
  b.onclick = () => onOpen(row);
  el.append(h, m, b);
  return el;
}

export function CatalogMap({ rows, onOpen }: { rows: readonly MapRow[]; onOpen: (row: MapRow) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | undefined>(undefined);
  const layer = useRef<L.LayerGroup | undefined>(undefined);
  const open = useRef(onOpen);
  open.current = onOpen;

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { preferCanvas: true, renderer: new SafeCanvas({ padding: 0.3 }), zoomControl: true, attributionControl: true, maxBounds: [[45.2, 5.2], [48.3, 11.2]] });
    m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
    L.tileLayer(WINTER, { maxZoom: 18, minZoom: 7, attribution: '© swisstopo' }).addTo(m);
    m.fitBounds(SWITZERLAND, { padding: [4, 4] });
    map.current = m;
    const g = L.layerGroup().addTo(m);
    layer.current = g;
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
    // A narrow search or filter: zoom to the hits; otherwise the whole country.
    const hits = rows.map((r): L.LatLngTuple => [r.c.summit.lat, r.c.summit.lon]);
    if (hits.length > 0 && hits.length <= 60) m.fitBounds(L.latLngBounds(hits), { padding: [28, 28], maxZoom: 12, animate: false });
    else m.fitBounds(SWITZERLAND, { padding: [4, 4], animate: false });
    g.clearLayers();
    // Starred and own places on top and larger.
    const ordered = [...rows].sort((a, b) => Number(!!a.c.favorite || a.own) - Number(!!b.c.favorite || b.own));
    for (const row of ordered) {
      const { c } = row;
      const dot = KIND_DOT[c.kind];
      const big = !!c.favorite || row.own;
      L.circleMarker([c.summit.lat, c.summit.lon], {
        radius: big ? 7 : 3.5,
        color: c.favorite ? '#D52B1E' : dot.stroke,
        weight: big ? 2.5 : 1,
        fillColor: dot.fill,
        fillOpacity: 1,
      })
        .bindPopup(() => popup(row, (r) => open.current(r)))
        .addTo(g);
    }
  }, [rows]);

  return <div ref={box} className="catalog-map" role="region" aria-label="Karte aller Orte" />;
}
