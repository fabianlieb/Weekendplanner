// Small map of the done places (Leaflet, loaded only here).
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { LogEntry } from '../../data/logbook';

const WINTER = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe-winter/default/current/3857/{z}/{x}/{y}.jpeg';

export function LogbookMap({ entries }: { entries: readonly LogEntry[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const map = L.map(box.current, { zoomControl: true, attributionControl: true, maxBounds: [[45.2, 5.2], [48.3, 11.2]] });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
    L.tileLayer(WINTER, { maxZoom: 18, minZoom: 7, attribution: '© swisstopo' }).addTo(map);
    const pts: L.LatLngExpression[] = [];
    for (const e of entries) {
      if (!e.point) continue;
      pts.push([e.point.lat, e.point.lon]);
      const el = document.createElement('div');
      el.className = 'map-popup';
      const t = document.createElement('strong');
      t.textContent = e.name;
      const d = document.createElement('span');
      d.textContent = `${e.date.split('-').reverse().join('.')} · ${e.activityLabel}`;
      el.append(t, d);
      L.marker([e.point.lat, e.point.lon], {
        icon: L.divIcon({ className: 'map-pin map-pin-suggestion', html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9] }),
      })
        .bindPopup(el)
        .addTo(map);
    }
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 10 });
    else map.setView(pts[0] ?? [46.8, 8.2], pts.length ? 10 : 7);
    return () => {
      map.remove();
    };
  }, [entries]);
  return <div ref={box} className="log-map" role="region" aria-label="Karte der gemachten Touren" />;
}
