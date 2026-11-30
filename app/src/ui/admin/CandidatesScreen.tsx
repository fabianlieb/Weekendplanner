import { getDb } from '../../data/db';
import { PlusIcon } from '../icons';
import { SEED_CANDIDATES } from '../../data/seed';
import { PageHead } from '../components';
import { CatalogBrowser } from './CatalogBrowser';
import { navigate } from '../router';

export async function loadSeed(): Promise<number> {
  const db = getDb();
  const existing = new Set((await db.candidates.toArray()).map((c) => c.id));
  const fresh = SEED_CANDIDATES.filter((c) => !existing.has(c.id));
  await db.candidates.bulkPut(fresh);
  return fresh.length;
}

export function CandidatesScreen({ welcome = false }: { welcome?: boolean }) {
  const add = (
    <button type="button" className="btn btn-icon head-action" aria-label="Eigenen Ort hinzufügen" title="Eigenen Ort hinzufügen" onClick={() => navigate('list', { edit: 'new' })}>
      <PlusIcon />
    </button>
  );
  return (
    <>
      <PageHead overline="Liste" title="Orte" action={add} lead="Die App schlägt aus diesen Orten vor. Eigene Orte ergänzt du mit dem Plus." />
      {welcome && (
        <button type="button" className="btn btn-primary" onClick={() => navigate('thursday')}>
          Fertig: Vorschläge zeigen
        </button>
      )}
      <CatalogBrowser />
    </>
  );
}
