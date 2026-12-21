// Browse all places: the catalogue (swisstopo/SAC routes, ASTRA trails, ski areas, photo spots) and
// the own entries, on a map and as a list. Search and filter apply to both. Star, hide.
// The list is sorted by estimated travel time from the first start point.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { getCatalog, setCatalogState } from '../../data/catalog';
import { getDb } from '../../data/db';
import { getProfile, listCandidates, setFavorite } from '../../data/repositories';
import { resortsNow } from '../../data/resortReports';
import { matchResort, type ResortReport } from '../../engine/resort';
import { resortLine } from '../resortText';
import { travelFor } from '../../engine/travel';
import type { Candidate, CandidateKind } from '../../engine/types';
import { Choice, useAsync } from '../components';
import { formatDuration } from '../format';
import { KIND_LABEL, KIND_ORDER, KIND_PLURAL } from '../labels';
import { navigate } from '../router';
import type { MapRow } from './CatalogMap';
import { PlaceSymbolIcon } from '../placeSymbols';
import { Icon } from '../icons';

const CatalogMap = lazy(() => import('./CatalogMap').then((m) => ({ default: m.CatalogMap })));

type KindFilter = 'all' | CandidateKind;
const PAGE = 40;
/** Search and filter survive going to a place and back (per browser tab). */
const FILTER_KEY = 'places-filter';

function readFilter(): { q: string; kind: KindFilter } {
  try {
    const v = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? 'null') as { q?: string; kind?: KindFilter } | null;
    return { q: v?.q ?? '', kind: v?.kind ?? 'all' };
  } catch {
    return { q: '', kind: 'all' };
  }
}

export function catalogMeta(c: Candidate, travel?: number): string {
  const parts: string[] = [c.overnight ? `${KIND_LABEL[c.kind]} mit Übernachtung` : KIND_LABEL[c.kind]];
  if (c.difficulty) parts.push(c.difficulty);
  if (c.elevationGain) parts.push(`${c.elevationGain} Hm`);
  if (c.overnight) parts.push('2 Tage');
  else if (c.kind !== 'ski_resort') parts.push(`${c.durationHours} h`);
  if (travel !== undefined) parts.push(`ca. ${formatDuration(travel)}`);
  if (c.kind === 'snowshoe_trail') parts.push(c.signposted ? 'signalisiert' : 'nicht signalisiert');
  // Lines break between the facts, not inside one («ca. 35 min»).
  return parts.map((p) => p.replace(/ /g, '\u00a0')).join(' · ');
}

export function CatalogBrowser() {
  const db = getDb();
  const { data, reload } = useAsync(async () => ({ catalog: await getCatalog(db), own: await listCandidates(db), profile: await getProfile(db) }), []);
  // Open lifts and pistes come later than the list (own request, may be missing).
  const { data: reports } = useAsync(() => resortsNow(db), []);
  const [q, setQ] = useState(() => readFilter().q);
  const [kind, setKind] = useState<KindFilter>(() => readFilter().kind);
  useEffect(() => {
    try {
      sessionStorage.setItem(FILTER_KEY, JSON.stringify({ q, kind }));
    } catch {
      // private mode: the filter starts empty next time
    }
  }, [q, kind]);
  const [showHidden, setShowHidden] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const rows = useMemo(() => {
    if (!data) return [];
    const sp = data.profile.startPoints[0];
    const needle = q.trim().toLowerCase();
    const all = [...data.own.map((c) => ({ c, own: true })), ...data.catalog.map((c) => ({ c, own: false }))];
    return all
      .filter(({ c }) => (kind === 'all' || c.kind === kind) && (showHidden ? !c.active : c.active) && (!needle || c.name.toLowerCase().includes(needle)))
      .map(({ c, own }) => {
        const travel = sp ? travelFor(c, sp).minutes : undefined;
        return { c, own, travel, meta: catalogMeta(c, travel) };
      })
      .sort((a, b) => Number(!!b.c.favorite) - Number(!!a.c.favorite) || (a.travel ?? 0) - (b.travel ?? 0));
  }, [data, q, kind, showHidden]);

  if (!data) return <span className="small muted">Orte werden geladen …</span>;

  const open = (r: Pick<MapRow, 'c' | 'own'>) => navigate('list', r.own ? { edit: r.c.id } : { catalog: r.c.id });
  const toggleStar = async (c: Candidate, own: boolean) => {
    if (own) await setFavorite(db, c.id, !c.favorite);
    else await setCatalogState(db, c.id, { favorite: !c.favorite });
    reload();
  };

  return (
    <div className="stack">
      <input className="input" type="search" placeholder="Suchen, z. B. Pizol" value={q} onChange={(e) => (setQ(e.target.value), setLimit(PAGE))} aria-label="Orte durchsuchen" />
      <Choice<KindFilter>
        className="compact"
        label="Art"
        options={[
          { value: 'all', label: 'Alle' },
          { value: 'ski_tour', label: 'Skitour' },
          { value: 'snowshoe_trail', label: 'Schneeschuh' },
          { value: 'ski_resort', label: 'Ski' },
          { value: 'photo_spot', label: 'Foto' },
        ]}
        value={kind}
        onChange={(k) => (setKind(k), setLimit(PAGE))}
      />
      <Suspense fallback={<div className="catalog-map" aria-hidden="true" />}>
        <CatalogMap rows={rows} fitKey={`${q.trim().toLowerCase()}|${kind}|${showHidden}`} onOpen={open} />
      </Suspense>
      <div className="map-legend tiny muted" aria-label="Legende">
        {KIND_ORDER.map((k) => (
          <span key={k}>
            <PlaceSymbolIcon kind={k} size={18} />
            {KIND_PLURAL[k]}
          </span>
        ))}
        <span>
          <i className="dot dot-star" aria-hidden="true" />
          gemerkt
        </span>
      </div>
      <span className="tiny muted list-count">
        {rows.length.toLocaleString('de-CH')} {showHidden ? 'ausgeblendete ' : ''}Orte · nach Anreise{data.profile.startPoints[0] ? ` ab ${data.profile.startPoints[0].name}` : ''}
      </span>
      <div className="list">
        {rows.slice(0, limit).map(({ c, own, meta }) => (
          <div key={c.id} className="list-item">
            <button type="button" className="list-main with-symbol" onClick={() => open({ c, own })}>
              <PlaceSymbolIcon kind={c.kind} size={28} />
              <span className="list-text">
                <span className="name">
                  {c.name}
                  {own && <span className="own-tag">eigen</span>}
                </span>
                <span className="meta">{meta}</span>
                <ResortMeta c={c} reports={reports} />
              </span>
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              aria-pressed={c.favorite === true}
              aria-label={`${c.name} auf die Merkliste`}
              onClick={() => void toggleStar(c, own)}
            >
              <Icon name={c.favorite ? 'starFilled' : 'star'} size={22} />
            </button>
          </div>
        ))}
      </div>
      {rows.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit(limit + PAGE)}>
          Mehr anzeigen ({rows.length - limit})
        </button>
      )}
      <button type="button" className="back-link" onClick={() => (setShowHidden(!showHidden), setLimit(PAGE))}>
        {showHidden && <Icon name="back" size={16} />}
        {showHidden ? 'Zurück zu allen Orten' : 'Ausgeblendete anzeigen'}
        {!showHidden && <Icon name="next" size={16} />}
      </button>
      {data.own.length > 0 && (
        <button type="button" className="back-link" onClick={() => navigate('list', { travel: '1' })}>
          Anreisezeiten eigener Orte <Icon name="next" size={16} />
        </button>
      )}
    </div>
  );
}

/** «16/17 Lifte · 54/65 km Pisten offen» below a ski area, where reported. */
function ResortMeta({ c, reports }: { c: Candidate; reports: readonly ResortReport[] | undefined }) {
  const r = c.kind === 'ski_resort' && reports ? matchResort(c, reports) : undefined;
  return r ? <span className="meta">{resortLine(r)}</span> : null;
}
