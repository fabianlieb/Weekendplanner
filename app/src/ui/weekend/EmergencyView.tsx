// Emergency card: call Rega 1414 or 112 with one tap, and read out the own position (LV95 and
// WGS84). The position comes from GPS and also works without mobile data.
import { useEffect, useState } from 'react';
import { PageHead, Section, showToast } from '../components';
import { swisstopoUrl, wgs84ToLv95 } from '../geo';
import { navigate } from '../router';

interface Fix {
  lat: number;
  lon: number;
  accuracy: number;
  altitude?: number;
  at: number;
}

/** «2'600'123» – Swiss thousands separator. */
export function swissNumber(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

/** Text to read out or send: LV95, WGS84, altitude, accuracy. */
export function positionText(f: Pick<Fix, 'lat' | 'lon' | 'accuracy' | 'altitude'>): string {
  const { e, n } = wgs84ToLv95(f);
  const alt = f.altitude !== undefined ? ` · Höhe ca. ${Math.round(f.altitude)} m` : '';
  return `LV95 ${swissNumber(e)} / ${swissNumber(n)} · WGS84 ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}${alt} · Genauigkeit ±${Math.round(f.accuracy)} m`;
}

export function EmergencyView() {
  const [fix, setFix] = useState<Fix>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setError('Dieses Gerät gibt keine Position heraus.');
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) =>
        setFix({
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          accuracy: p.coords.accuracy,
          ...(p.coords.altitude !== null ? { altitude: p.coords.altitude } : {}),
          at: p.timestamp,
        }),
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'Standort ist nicht freigegeben (Einstellungen → Datenschutz → Ortungsdienste).' : 'Position gerade nicht verfügbar.'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const lv = fix ? wgs84ToLv95(fix) : undefined;
  const sharePosition = async () => {
    if (!fix) return;
    const text = `Meine Position: ${positionText(fix)}\n${swisstopoUrl(fix, 10)}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Meine Position', text });
      else {
        await navigator.clipboard.writeText(text);
        showToast('Position kopiert.');
      }
    } catch {
      // cancelled
    }
  };

  return (
    <>
      <button type="button" className="back-link" onClick={() => history.length > 1 ? history.back() : navigate('thursday')}>
        ‹ Zurück
      </button>
      <PageHead overline="Notfall" title="Hilfe rufen" />

      <div className="sos-calls">
        <a className="btn btn-primary sos-call" href="tel:1414">
          <span className="sos-number">1414</span>
          <span>Rega anrufen</span>
        </a>
        <a className="btn btn-dark sos-call" href="tel:112">
          <span className="sos-number">112</span>
          <span>Notruf</span>
        </a>
      </div>
      <span className="small muted">112 geht auch ohne eigenes Netz über ein anderes Mobilfunknetz. Mit der Rega-App wird die Position beim Alarm automatisch übermittelt.</span>

      <Section title="Deine Position" aside="GPS, auch ohne Mobilfunk">
        {fix && lv ? (
          <div className="sos-position">
            <span className="tiny muted">LV95 (Landeskoordinaten)</span>
            <strong className="sos-coords">
              {swissNumber(lv.e)} / {swissNumber(lv.n)}
            </strong>
            <span className="tiny muted">WGS84</span>
            <strong className="sos-coords small-coords">
              {fix.lat.toFixed(5)}, {fix.lon.toFixed(5)}
            </strong>
            <span className="small">
              {fix.altitude !== undefined ? `Höhe ca. ${Math.round(fix.altitude)} m · ` : ''}Genauigkeit ±{Math.round(fix.accuracy)} m · Stand{' '}
              {new Date(fix.at).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
            <button type="button" className="btn" onClick={() => void sharePosition()}>
              Position senden
            </button>
          </div>
        ) : (
          <span className="small muted">{error ?? 'Position wird gesucht …'}</span>
        )}
      </Section>
    </>
  );
}
