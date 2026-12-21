import { useEffect, useState } from 'react';
import { WhyNotSection } from './WhyNotSection';
import { Errors, validateCandidate } from '../../data/backup';
import { getDb } from '../../data/db';
import { deleteCandidate, getProfile, listCandidates, newId, saveCandidate } from '../../data/repositories';
import { travelFor } from '../../engine/suggest';
import { formatTime } from '../../engine/util';
import type { Candidate, CandidateKind, Profile } from '../../engine/types';
import { Choice, Field, Section, showToast, useAsync } from '../components';
import { formatCoordinates, googleMapsUrl, parseCoordinatesOrLink as parseCoordinates, swisstopoUrl } from '../geo';
import { KIND_LABEL } from '../labels';
import { navigate } from '../router';
import { Icon } from '../icons';

interface Draft {
  id: string;
  name: string;
  kind: CandidateKind;
  region: string;
  valleyCoords: string;
  valleyElevation: string;
  summitCoords: string;
  summitElevation: string;
  elevationGain: string;
  durationHours: string;
  approachMinutes: string;
  access: 'walk' | 'lift' | 'snowshoe_trail';
  liftFirst: string;
  liftLast: string;
  liftRide: string;
  /** Timetable from the start list (seasons, revision); kept while the times above are unchanged. */
  liftOrig?: Candidate['lift'];
  travel: Record<string, string>;
  signposted: boolean;
  eveningPossible: boolean;
  priceChf: string;
  done: boolean;
  active: boolean;
  note: string;
  difficulty: string;
  link: string;
  photoSpotIds: string[];
  gpx?: string;
  parkingCoords: string;
  packing: string;
  favorite: boolean;
}

const KINDS: CandidateKind[] = ['ski_tour', 'snowshoe_trail', 'ski_resort', 'photo_spot'];

const POINT_LABELS: Record<CandidateKind, { valley: string; valleyHint: string; summit: string }> = {
  ski_resort: { valley: 'Talstation', valleyHint: 'Wo du parkierst bzw. einsteigst.', summit: 'Bergstation (höchster Punkt)' },
  ski_tour: { valley: 'Startpunkt', valleyHint: 'Parkplatz oder Bergstation, wo der Aufstieg beginnt.', summit: 'Gipfel' },
  snowshoe_trail: { valley: 'Start Trail', valleyHint: 'Parkplatz oder Haltestelle.', summit: 'Höchster Punkt' },
  photo_spot: { valley: 'Talpunkt', valleyHint: 'Ort tief im Tal davor – Bezugspunkt für die Nebelmeer-Erkennung.', summit: 'Fotostandort' },
};

const str = (n: number | undefined) => (n === undefined ? '' : String(n));
/** «08:30» or «8.30» → minutes; undefined if not a time. */
const clockMinutes = (s: string): number | undefined => {
  const m = s.trim().match(/^(\d{1,2})[:.h](\d{2})$/);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
};
const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')));

function toDraft(c: Candidate | undefined, kind: CandidateKind): Draft {
  return {
    id: c?.id ?? newId(),
    name: c?.name ?? '',
    kind: c?.kind ?? kind,
    region: c?.region ?? '',
    valleyCoords: c ? formatCoordinates(c.valley) : '',
    valleyElevation: str(c?.valley.elevation),
    summitCoords: c ? formatCoordinates(c.summit) : '',
    summitElevation: str(c?.summit.elevation),
    elevationGain: str(c?.elevationGain),
    durationHours: str(c?.durationHours),
    approachMinutes: str(c?.approachMinutes),
    access: c?.access ?? 'walk',
    liftFirst: c?.lift ? formatTime(c.lift.first) : '',
    liftLast: c?.lift ? formatTime(c.lift.last) : '',
    liftRide: str(c?.lift?.rideMinutes),
    ...(c?.lift ? { liftOrig: c.lift } : {}),
    travel: Object.fromEntries(Object.entries(c?.travelMinutes ?? {}).map(([k, v]) => [k, String(v)])),
    signposted: c?.signposted ?? false,
    eveningPossible: c?.eveningPossible ?? false,
    priceChf: str(c?.priceChf),
    done: c?.done ?? false,
    active: c?.active ?? true,
    note: c?.note ?? '',
    difficulty: c?.difficulty ?? '',
    link: c?.link ?? '',
    photoSpotIds: c?.photoSpotIds ?? [],
    ...(c?.gpx ? { gpx: c.gpx } : {}),
    parkingCoords: c?.parking ? formatCoordinates(c.parking) : '',
    packing: (c?.packing ?? []).join(String.fromCharCode(10)),
    favorite: c?.favorite ?? false,
  };
}

/** Builds the raw object for validation; only fields relevant for the kind are kept. */
function fromDraft(d: Draft): Record<string, unknown> {
  const v = parseCoordinates(d.valleyCoords);
  const s = parseCoordinates(d.summitCoords);
  const isTour = d.kind === 'ski_tour' || d.kind === 'snowshoe_trail';
  const travel: Record<string, number> = {};
  for (const [k, val] of Object.entries(d.travel)) {
    const n = num(val);
    if (n !== undefined) travel[k] = n;
  }
  const opt = (key: string, value: unknown, when = true) => (when && value !== undefined && value !== '' ? { [key]: value } : {});
  return {
    id: d.id,
    name: d.name,
    kind: d.kind,
    valley: v ? { ...v, elevation: num(d.valleyElevation) } : undefined,
    summit: s ? { ...s, elevation: num(d.summitElevation) } : undefined,
    durationHours: num(d.durationHours),
    travelMinutes: travel,
    done: d.done,
    active: d.active,
    ...opt('region', d.region.trim()),
    ...opt('elevationGain', num(d.elevationGain), isTour),
    ...opt('difficulty', d.difficulty.trim(), isTour),
    ...opt('approachMinutes', num(d.approachMinutes), d.kind === 'photo_spot'),
    ...opt('access', d.access === 'walk' ? undefined : d.access, d.kind === 'photo_spot'),
    ...opt(
      'lift',
      (() => {
        const first = clockMinutes(d.liftFirst);
        const last = clockMinutes(d.liftLast);
        const ride = num(d.liftRide);
        if (first === undefined || last === undefined || ride === undefined) return undefined;
        const o = d.liftOrig;
        // Unchanged times: keep the seasons of the timetable.
        if (o && o.first === first && o.last === last && o.rideMinutes === ride) return o;
        return { first, last, rideMinutes: ride };
      })(),
      d.kind === 'photo_spot' && d.access === 'lift',
    ),
    ...opt('signposted', d.signposted, d.kind === 'snowshoe_trail'),
    ...opt('eveningPossible', d.eveningPossible, isTour),
    ...opt('priceChf', num(d.priceChf), d.kind === 'ski_resort'),
    ...opt('note', d.note.trim()),
    ...opt('link', d.link.trim()),
    ...opt('photoSpotIds', d.photoSpotIds.length ? d.photoSpotIds : undefined, d.kind !== 'photo_spot'),
    ...opt('gpx', d.gpx, isTour),
    ...opt('parking', parseCoordinates(d.parkingCoords)),
    ...opt('favorite', d.favorite || undefined),
    ...opt(
      'packing',
      (() => {
        const list = d.packing.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        return list.length ? list : undefined;
      })(),
    ),
  };
}

export function CandidateEditor({ id, kind }: { id?: string; kind?: string }) {
  const db = getDb();
  const { data } = useAsync(async () => ({ profile: await getProfile(db), all: await listCandidates(db) }), [id]);
  const [d, setD] = useState<Draft>();
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!data) return;
    const existing = id ? data.all.find((c) => c.id === id) : undefined;
    setD(toDraft(existing, (KINDS.includes(kind as CandidateKind) ? kind : 'ski_tour') as CandidateKind));
  }, [data, id, kind]);

  if (!data || !d) return null;
  const { profile, all } = data;
  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch });
  const labels = POINT_LABELS[d.kind];
  const isTour = d.kind === 'ski_tour' || d.kind === 'snowshoe_trail';
  const photoSpots = all.filter((c) => c.kind === 'photo_spot' && c.id !== d.id);
  const back = () => navigate('list');

  const save = async () => {
    const e = new Errors();
    const c = validateCandidate(fromDraft(d), 'Eintrag', e);
    if (!parseCoordinates(d.valleyCoords)) e.add(labels.valley, 'Koordinaten nicht lesbar');
    if (!parseCoordinates(d.summitCoords)) e.add(labels.summit, 'Koordinaten nicht lesbar');
    if (d.parkingCoords.trim() && !parseCoordinates(d.parkingCoords)) e.add('Parkplatz', 'Koordinaten nicht lesbar');
    if (!c || e.list.length) {
      setErrors([...new Set(e.list.map((m) => m.replace(/^Eintrag\.?/, '').replace(/^: /, '')))]);
      return;
    }
    await saveCandidate(db, c);
    showToast('Gespeichert.');
    back();
  };

  const remove = async () => {
    if (!window.confirm(`«${d.name}» löschen? Auch die Risikoeinträge dazu werden gelöscht.`)) return;
    await deleteCandidate(db, d.id);
    showToast('Gelöscht.');
    back();
  };

  const loadGpx = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    if (!/<gpx[\s>]/i.test(text)) return showToast('Das ist keine GPX-Datei.');
    set({ gpx: text });
  };

  const isNew = !all.some((c) => c.id === d.id);

  return (
    <div className="stack">
      <button type="button" className="back-link" onClick={back}>
        <Icon name="back" size={16} /> Orte
      </button>
      <header className="page-head">
        <span className="overline">{isNew ? 'Neuer Eintrag' : KIND_LABEL[d.kind]}</span>
        <h1>{d.name || 'Ohne Namen'}</h1>
      </header>

      {!isNew && <WhyNotSection candidateId={d.id} />}

      <Section title="Grunddaten">
        <Choice<CandidateKind> label="Typ" wrap options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} value={d.kind} onChange={(k) => set({ kind: k })} />
        <Field label="Name" htmlFor="c-name">
          <input id="c-name" className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Region" htmlFor="c-region">
          <input id="c-region" className="input" value={d.region} onChange={(e) => set({ region: e.target.value })} />
        </Field>
      </Section>

      <PointFields
        title={labels.valley}
        hint={labels.valleyHint}
        coords={d.valleyCoords}
        elevation={d.valleyElevation}
        onCoords={(valleyCoords) => set({ valleyCoords })}
        onElevation={(valleyElevation) => set({ valleyElevation })}
        idPrefix="v"
      />
      <PointFields
        title={labels.summit}
        coords={d.summitCoords}
        elevation={d.summitElevation}
        onCoords={(summitCoords) => set({ summitCoords })}
        onElevation={(summitElevation) => set({ summitElevation })}
        idPrefix="s"
      />

      <ParkingField value={d.parkingCoords} onChange={(parkingCoords) => set({ parkingCoords })} kind={d.kind} />

      <Section title="Aufwand">
        <div className="grid-2">
          {isTour && (
            <Field label="Höhenmeter" htmlFor="c-gain">
              <input id="c-gain" className="input" inputMode="numeric" value={d.elevationGain} onChange={(e) => set({ elevationGain: e.target.value })} />
            </Field>
          )}
          {isTour && (
            <Field label={d.kind === 'ski_tour' ? 'SAC-Grad (L, WS, ZS …)' : 'SAC-Grad (WT1–WT6)'} htmlFor="c-diff">
              <input
                id="c-diff"
                className="input"
                value={d.difficulty}
                placeholder={d.kind === 'ski_tour' ? 'z. B. WS+' : 'z. B. WT3'}
                onChange={(e) => set({ difficulty: e.target.value })}
              />
            </Field>
          )}
          <Field label={d.kind === 'ski_resort' ? 'Skitag (h)' : d.kind === 'photo_spot' ? 'Mind. Zeit vor Ort (h)' : 'Dauer total (h)'} htmlFor="c-dur">
            <input id="c-dur" className="input" inputMode="decimal" value={d.durationHours} onChange={(e) => set({ durationHours: e.target.value })} />
          </Field>
          {d.kind === 'photo_spot' && (
            <Field label={d.access === 'lift' ? 'Fussweg ab Bergstation (min)' : 'Fussweg ab Parkplatz (min, einfach)'} htmlFor="c-appr">
              <input id="c-appr" className="input" inputMode="numeric" value={d.approachMinutes} onChange={(e) => set({ approachMinutes: e.target.value })} />
            </Field>
          )}
          {d.kind === 'ski_resort' && (
            <Field label="Tageskarte (CHF)" htmlFor="c-price">
              <input id="c-price" className="input" inputMode="decimal" value={d.priceChf} onChange={(e) => set({ priceChf: e.target.value })} />
            </Field>
          )}
        </div>
        {d.kind === 'photo_spot' && (
          <>
            <Choice<Draft['access']>
              label="Zugang"
              wrap
              options={[
                { value: 'walk', label: 'Zu Fuss' },
                { value: 'lift', label: 'Bergbahn oder Bahn' },
                { value: 'snowshoe_trail', label: 'Schneeschuhtrail' },
              ]}
              value={d.access}
              onChange={(access) => set({ access })}
            />
            {d.access === 'lift' ? (
              <>
                <div className="grid-2">
                  <Field label="Erste Bergfahrt" htmlFor="c-lf">
                    <input id="c-lf" className="input" inputMode="numeric" placeholder="08:30" value={d.liftFirst} onChange={(e) => set({ liftFirst: e.target.value })} />
                  </Field>
                  <Field label="Letzte Talfahrt" htmlFor="c-ll">
                    <input id="c-ll" className="input" inputMode="numeric" placeholder="16:30" value={d.liftLast} onChange={(e) => set({ liftLast: e.target.value })} />
                  </Field>
                  <Field label="Fahrzeit (min)" htmlFor="c-lr">
                    <input id="c-lr" className="input" inputMode="numeric" value={d.liftRide} onChange={(e) => set({ liftRide: e.target.value })} />
                  </Field>
                </div>
                {d.liftOrig?.periods?.length ? (
                  <span className="tiny muted">
                    Fahrplan nach Saison{d.liftOrig.checkedOn ? ` (Stand ${d.liftOrig.checkedOn.split('-').reverse().join('.')}${d.liftOrig.source ? `, ${d.liftOrig.source}` : ''})` : ''}:{' '}
                    {d.liftOrig.periods
                      .map((p) => `${p.from.split('-').reverse().join('.')}–${p.to.split('-').reverse().join('.')} ${p.closed ? 'geschlossen' : `${formatTime(p.first ?? d.liftOrig!.first)}–${formatTime(p.last ?? d.liftOrig!.last)}`}`)
                      .join(' · ')}
                    . Ausserhalb dieser Daten wird der Spot nicht vorgeschlagen. Änderst du die Zeiten oben, gelten sie das ganze Jahr.
                  </span>
                ) : null}
                <span className="tiny muted">
                  Parkplatz = Talstation. Ohne erste Bergfahrt und letzte Talfahrt wird der Spot nicht vorgeschlagen; bei Sonnenaufgang und -untergang fahren viele Bahnen nicht.
                </span>
              </>
            ) : (
              <span className="tiny muted">
                Die App rechnet den Fussweg ab Parkplatz (ohne Parkplatz ab Talpunkt) auch selbst nach – im Winter 3 km/h und 300 Hm/h – und nimmt den längeren Wert. Über 90 Minuten wird der Spot nicht vorgeschlagen.
              </span>
            )}
          </>
        )}
        {d.kind === 'snowshoe_trail' && (
          <label className="check">
            <input type="checkbox" checked={d.signposted} onChange={(e) => set({ signposted: e.target.checked })} />
            Signalisierter Trail
          </label>
        )}
        {d.kind === 'snowshoe_trail' && !d.signposted && (
          <span className="tiny muted">
            Nicht signalisiert: braucht ein LVS-Set und eine Risikofarbe von heute – berechnet aus Bulletin und SAC-Grad (Feld «SAC-Grad», z. B. WT3).
          </span>
        )}
        {isTour && (
          <label className="check">
            <input type="checkbox" checked={d.eveningPossible} onChange={(e) => set({ eveningPossible: e.target.checked })} />
            Auch als Abendtour möglich
          </label>
        )}
      </Section>

      <TravelFields profile={profile} draft={d} onChange={(travel) => set({ travel })} />

      {d.kind !== 'photo_spot' && photoSpots.length > 0 && (
        <Section title="Fotospots zuordnen" aside="sonst automatisch im Umkreis">
          {photoSpots.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                checked={d.photoSpotIds.includes(s.id)}
                onChange={(e) => set({ photoSpotIds: e.target.checked ? [...d.photoSpotIds, s.id] : d.photoSpotIds.filter((x) => x !== s.id) })}
              />
              {s.name}
            </label>
          ))}
        </Section>
      )}

      <Section title="Weiteres">
        <label className="check">
          <input type="checkbox" checked={d.done} onChange={(e) => set({ done: e.target.checked })} />
          Schon gemacht (bewährt)
        </label>
        <label className="check">
          <input type="checkbox" checked={d.favorite} onChange={(e) => set({ favorite: e.target.checked })} />
          Merkliste (Spot-Radar meldet gute Bedingungen)
        </label>
        <label className="check">
          <input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} />
          Aktiv (wird vorgeschlagen)
        </label>
        <Field label="Link" hint="z. B. swisstopo, SAC-Tourenportal oder Instagram" htmlFor="c-link">
          <input id="c-link" className="input" type="url" inputMode="url" value={d.link} placeholder="https://" onChange={(e) => set({ link: e.target.value })} />
        </Field>
        <Field label="Zusätzlich mitnehmen" hint="Ein Gegenstand pro Zeile, z. B. Steigeisen, Bargeld für den Parkplatz." htmlFor="c-pack">
          <textarea id="c-pack" className="input" value={d.packing} onChange={(e) => set({ packing: e.target.value })} />
        </Field>
        <Field label="Notiz" htmlFor="c-note">
          <textarea id="c-note" className="input" value={d.note} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        {isTour && (
          <Field label="GPX-Track" hint={d.gpx ? 'Track hinterlegt.' : 'Optional, für den GPX-Export im Detailplan.'}>
            <div className="row">
              <label className="btn grow">
                {d.gpx ? 'Anderen Track wählen' : 'GPX-Datei wählen'}
                <input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" className="sr-only" onChange={(e) => void loadGpx(e.target.files?.[0])} />
              </label>
              {d.gpx && (
                <button type="button" className="btn btn-danger" onClick={() => set({ gpx: undefined })}>
                  Entfernen
                </button>
              )}
            </div>
          </Field>
        )}
      </Section>

      {errors.length > 0 && (
        <div className="errors" role="alert">
          {errors.map((e) => (
            <div key={e}>{e}</div>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-primary" onClick={() => void save()}>
        Speichern
      </button>
      {!isNew && (
        <button type="button" className="btn btn-danger" onClick={() => void remove()}>
          Löschen
        </button>
      )}
    </div>
  );
}

function PointFields(props: {
  title: string;
  hint?: string;
  coords: string;
  elevation: string;
  onCoords: (v: string) => void;
  onElevation: (v: string) => void;
  idPrefix: string;
}) {
  const parsed = parseCoordinates(props.coords);
  return (
    <Section title={props.title}>
      {props.hint && <span className="tiny muted">{props.hint}</span>}
      <Field label="Koordinaten" hint="Link von swisstopo, Google Maps oder Apple Maps einfügen – oder Koordinaten (WGS84 / LV95)" htmlFor={`${props.idPrefix}-coords`}>
        <input
          id={`${props.idPrefix}-coords`}
          className="input"
          inputMode="decimal"
          value={props.coords}
          aria-invalid={props.coords !== '' && !parsed}
          onChange={(e) => props.onCoords(e.target.value)}
        />
      </Field>
      {parsed && /https?:/.test(props.coords) && <span className="tiny">Gelesen: {formatCoordinates(parsed)}</span>}
      <div className="row">
        <Field label="Höhe (m ü. M.)" htmlFor={`${props.idPrefix}-elev`}>
          <input id={`${props.idPrefix}-elev`} className="input" inputMode="numeric" value={props.elevation} onChange={(e) => props.onElevation(e.target.value)} />
        </Field>
        {parsed && (
          <a className="btn btn-label" style={{ alignSelf: 'flex-end' }} href={swisstopoUrl(parsed)} target="_blank" rel="noreferrer">
            <Icon name="topo" size={20} /> In swisstopo prüfen
          </a>
        )}
      </div>
    </Section>
  );
}

function TravelFields({ profile, draft, onChange }: { profile: Profile; draft: Draft; onChange: (t: Record<string, string>) => void }) {
  const valley = parseCoordinates(draft.valleyCoords);
  if (profile.startPoints.length === 0) {
    return (
      <Section title="Anreise">
        <span className="small muted">Lege im Profil zuerst einen Startpunkt an.</span>
      </Section>
    );
  }
  return (
    <Section title="Anreise" aside="Minuten, einfache Fahrt">
      <div className="grid-2">
        {profile.startPoints.map((sp) => {
          const estimate = valley
            ? travelFor({ valley: { ...valley, elevation: 0 }, travelMinutes: {} } as unknown as Candidate, sp).minutes
            : undefined;
          return (
            <Field key={sp.id} label={`ab ${sp.name}`} hint={estimate !== undefined ? `Schätzung ca. ${estimate} min` : undefined} htmlFor={`t-${sp.id}`}>
              <input
                id={`t-${sp.id}`}
                className="input"
                inputMode="numeric"
                value={draft.travel[sp.id] ?? ''}
                placeholder={estimate !== undefined ? String(estimate) : ''}
                onChange={(e) => onChange({ ...draft.travel, [sp.id]: e.target.value })}
              />
            </Field>
          );
        })}
      </div>
      <span className="tiny muted">Leer = Schätzung aus der Luftlinie (wird als «geschätzt» angezeigt).</span>
    </Section>
  );
}

function ParkingField({ value, onChange, kind }: { value: string; onChange: (v: string) => void; kind: CandidateKind }) {
  const parsed = parseCoordinates(value);
  return (
    <Section title="Parkplatz" aside="optional, für die Navigation">
      <Field
        label="Koordinaten"
        hint={
          kind === 'photo_spot'
            ? 'Wo du parkierst bzw. einsteigst (bei Bergbahnen die Talstation). Leer = Talpunkt.'
            : 'swisstopo-Link oder Koordinaten. Leer = Navigation zum Startpunkt.'
        }
        htmlFor="p-coords"
      >
        <input id="p-coords" className="input" inputMode="url" value={value} aria-invalid={value !== '' && !parsed} onChange={(e) => onChange(e.target.value)} />
      </Field>
      {parsed && (
        <div className="row">
          <span className="small grow">{formatCoordinates(parsed)}</span>
          <a className="btn btn-label" href={googleMapsUrl(parsed)} target="_blank" rel="noreferrer">
            <Icon name="pin" size={20} /> In Google Maps prüfen
          </a>
        </div>
      )}
    </Section>
  );
}
