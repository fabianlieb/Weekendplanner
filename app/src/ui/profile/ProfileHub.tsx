// «Profil»: three pages – Tourenbuch, Präferenzen, Über mich.
import { PageHead } from '../components';
import { navigate } from '../router';

const PAGES = [
  { page: 'log', title: 'Tourenbuch', text: 'Deine Touren und Ausflüge, Höhenmeter, Karte und Auswertung' },
  { page: 'prefs', title: 'Präferenzen', text: 'Anreise mit Auto oder ÖV · was die App gelernt hat · Backup und Import' },
  { page: 'me', title: 'Über mich', text: 'Sportarten und Niveau, Material, Kondition, Startpunkte' },
] as const;

export function ProfileHub() {
  return (
    <>
      <PageHead overline="Profil" title="Du und deine Touren" />
      <nav className="hub-list" aria-label="Profil">
        {PAGES.map((p) => (
          <button key={p.page} type="button" className="hub-item" onClick={() => navigate('profile', { page: p.page })}>
            <span className="hub-text">
              <strong>{p.title}</strong>
              <span className="small muted">{p.text}</span>
            </span>
            <span className="hub-arrow" aria-hidden="true">
              ›
            </span>
          </button>
        ))}
      </nav>
    </>
  );
}

export function BackToProfile() {
  return (
    <button type="button" className="back-link" onClick={() => navigate('profile')}>
      ‹ Profil
    </button>
  );
}
