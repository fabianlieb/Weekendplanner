// Präferenzen: what the app learned from your choices and ratings (with reset), and your data.
import { getCatalog } from '../../data/catalog';
import { getDb } from '../../data/db';
import { LEARNING_SINCE_KEY, loadPreferences, resetLearning, weekendKey } from '../../data/planner';
import { getLastInput, getProfile, listFeedback, saveLastInput, saveProfile } from '../../data/repositories';
import { THRESHOLDS } from '../../engine/thresholds';
import { ACTIVITY_LABEL } from '../../engine/texts';
import type { Activity, TravelMode } from '../../engine/types';
import { zurichToday } from '../../engine/util';
import { Choice, PageHead, Section, showToast, useAsync } from '../components';
import { navigate } from '../router';
import { BackToProfile } from './ProfileHub';
import { ACTIVITY_KIND, PlaceSymbolIcon } from '../placeSymbols';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

export function PreferencesScreen() {
  const db = getDb();
  const { data, reload } = useAsync(async () => {
    const today = zurichToday();
    const [prefs, catalog, own, since] = await Promise.all([
      listFeedback(db).then((f) => loadPreferences(db, f, weekendKey(today))),
      getCatalog(db),
      db.candidates.toArray(),
      db.settings.get(LEARNING_SINCE_KEY),
    ]);
    const names = new Map([...catalog, ...own].map((c) => [c.id, c.name]));
    const places = Object.entries(prefs.candidate)
      .map(([id, pts]) => ({ id, name: names.get(id) ?? id, pts }))
      .sort((a, b) => b.pts - a.pts);
    return { prefs, places, since: since?.value as string | undefined, profile: await getProfile(db) };
  }, []);
  if (!data) return null;
  const { prefs, places, since, profile } = data;
  const mode: TravelMode = profile.travelMode ?? profile.startPoints[0]?.mode ?? 'car';

  /** Saves the preference; older per-start-point settings and the weekend override give way to it. */
  const setMode = async (travelMode: TravelMode) => {
    await saveProfile(db, { ...profile, travelMode, startPoints: profile.startPoints.map(({ mode: _m, ...s }) => s) });
    const last = await getLastInput(db);
    if (last?.travelMode) {
      const { travelMode: _t, ...rest } = last;
      await saveLastInput(db, rest);
    }
    showToast(travelMode === 'transit' ? 'Anreise mit ÖV.' : 'Anreise mit dem Auto.');
    reload();
  };
  const activities = Object.entries(prefs.activity) as [Activity, number][];

  const reset = async () => {
    if (!window.confirm('Gelerntes zurücksetzen? Frühere Wahlen und Bewertungen zählen danach nicht mehr für die Reihenfolge.')) return;
    await resetLearning(db, zurichToday());
    showToast('Zurückgesetzt.');
    reload();
  };

  return (
    <>
      <BackToProfile />
      <PageHead
        overline="Profil"
        title="Präferenzen"
        help={
          <ul>
            <li>
              <strong>Anreise:</strong> Auto = Fahrzeiten über OSRM zum Parkplatz oder Start. ÖV = Fahrplan (transport.opendata.ch), keine Abfahrt vor 05:30, im
              Detailplan die Verbindung hin und zurück. Für ein einzelnes Wochenende unter «Anpassen» änderbar.
            </li>
            <li>
              <strong>Gelernt:</strong> aus «Plan wählen» (zählt doppelt) und deinen Bewertungen «passt» / «passt nicht». Ändert nur die Reihenfolge, nie die
              Sicherheitsfilter. Pro Sportart höchstens ±{THRESHOLDS.learning.maxActivityPoints} Punkte, erst ab {THRESHOLDS.learning.minSignals} Signalen.
            </li>
            <li>
              <strong>Daten:</strong> liegen nur auf diesem Gerät. Ein Backup speichert Profil, Liste, Bewertungen und Tourenbuch als Datei.
            </li>
          </ul>
        }
      />

      <Section title="Anreise">
        <Choice<TravelMode>
          label="Anreise mit"
          options={[
            { value: 'car', label: 'Auto' },
            { value: 'transit', label: 'ÖV' },
          ]}
          value={mode}
          onChange={(m) => void setMode(m)}
        />
      </Section>

      <Section title="Was die App gelernt hat" aside={`${prefs.signals} Signale`}>
        {activities.length === 0 && places.length === 0 ? (
          <span className="small">Noch nichts gelernt.</span>
        ) : (
          <>
            {activities.length > 0 && (
              <ul className="pref-list">
                {activities.map(([a, pts]) => (
                  <li key={a}>
                    <PlaceSymbolIcon kind={ACTIVITY_KIND[a]} size={24} />
                    <span className="grow">{ACTIVITY_LABEL[a]}</span>
                    <strong className={pts >= 0 ? '' : 'accent'}>{signed(pts)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {places.length > 0 && (
              <ul className="pref-list">
                {places.map((p) => (
                  <li key={p.id}>
                    <span className="grow">{p.name}</span>
                    <strong className={p.pts >= 0 ? '' : 'accent'}>{signed(p.pts)}</strong>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {since && <span className="tiny muted">Zählt ab {since.split('-').reverse().join('.')} (zurückgesetzt).</span>}
        <button type="button" className="link-quiet" onClick={() => void reset()}>
          Gelerntes zurücksetzen
        </button>
      </Section>

      <Section title="Daten">
        <span className="small muted">Nur auf diesem Gerät gespeichert.</span>
        <button type="button" className="btn" onClick={() => navigate('backup')}>
          Backup und Import
        </button>
      </Section>
    </>
  );
}
