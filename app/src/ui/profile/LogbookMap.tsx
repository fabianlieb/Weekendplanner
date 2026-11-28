// Small map of the done places (Leaflet, loaded only here).
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { LogEntry } from '../../data/logbook';
import { areaOfRegion } from '../../engine/areas';
import type { SlfRegion } from '../../engine/slf';

const WINTER = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe-winter/default/current/3857/{z}/{x}/{y}.jpeg';

/**
 * Done places as pins; with the SLF regions also the areas: visited ones tinted, the others only
 * outlined – the white spots.
 */
export function LogbookMap({ entries, regions = [], visitedAreas = [] }: { entries: readonly LogEntry[]; regions?: readonly SlfRegion[]; visitedAreas?: readonly string[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const map = L.map(box.current, { zoomControl: true, attributionControl: true, maxBounds: [[45.2, 5.2], [48.3, 11.2]] });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
    L.tileLayer(WINTER, { maxZoom: 18, minZoom: 7, attribution: '© swisstopo' }).addTo(map);
    if (regions.length) {
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D52B1E';
      for (const r of regions) {
        const area = areaOfRegion(r.id);
        const visited = !!area && visitedAreas.includes(area);
        const latlngs = r.polygons.map((rings) => rings.map((ring) => ring.map(([lon, lat]) => [lat, lon] as L.LatLngTuple)));
        L.polygon(latlngs, {
          interactive: false,
          color: visited ? accent : '#5E5E5E',
          weight: visited ? 0.6 : 0.4,
          opacity: visited ? 0.5 : 0.35,
          fillColor: accent,
          fillOpacity: visited ? 0.16 : 0,
        }).addTo(map);
      }
      map.attributionControl.addAttribution('Regionen: SLF');
    }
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
    // With the regions the whole country, so the areas not visited yet stand out.
    if (regions.length) map.fitBounds([[45.82, 5.96], [47.81, 10.49]], { padding: [6, 6] });
    else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 10 });
    else map.setView(pts[0] ?? [46.8, 8.2], pts.length ? 10 : 7);
    return () => {
      map.remove();
    };
  }, [entries, regions, visitedAreas]);
  return <div ref={box} className="log-map" role="region" aria-label="Karte der gemachten Touren" />;
}
