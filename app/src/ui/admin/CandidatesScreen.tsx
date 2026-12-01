import { getDb } from '../../data/db';
import { useState } from 'react';
import { InfoIcon, PlusIcon } from '../icons';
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
  const [help, setHelp] = useState(false);
  const actions = (
    <div className="head-actions">
      <button
        type="button"
        className={`btn btn-icon head-action${help ? ' on' : ''}`}
        aria-label="Hilfe zu den Orten"
        aria-expanded={help}
        title="Hilfe"
        onClick={() => setHelp(!help)}
      >
        <InfoIcon />
      </button>
      <button type="button" className="btn btn-icon head-action" aria-label="Eigenen Ort hinzufügen" title="Eigenen Ort hinzufügen" onClick={() => navigate('list', { edit: 'new' })}>
        <PlusIcon />
      </button>
    </div>
  );
  return (
    <>
      <PageHead overline="Liste" title="Orte" action={actions} />
      {help && (
        <div className="help-panel small">
          <p>Die App wählt die Vorschläge selbst aus diesen Orten – du musst nichts auswählen.</p>
          <ul>
            <li>
              <strong>Karte:</strong> Symbol antippen öffnet den Ort.
            </li>
            <li>
              <strong>Stern:</strong> Merkliste – der Spot-Radar meldet auf der Startseite, wann es sich dort lohnt.
            </li>
            <li>
              <strong>Plus:</strong> eigener Ort, z. B. ein Fotospot.
            </li>
            <li>
              <strong>Ausgeblendet:</strong> wird nie vorgeschlagen (am Ende der Liste).
            </li>
          </ul>
          <p className="muted">Routenangaben ohne Gewähr – Touren sorgfältig planen, z. B. im SAC-Tourenportal.</p>
        </div>
      )}
      {welcome && (
        <button type="button" className="btn btn-primary" onClick={() => navigate('thursday')}>
          Fertig: Vorschläge zeigen
        </button>
      )}
      <CatalogBrowser />
    </>
  );
}
