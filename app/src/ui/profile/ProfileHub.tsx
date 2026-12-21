// «Profil»: three pages – Tourenbuch, Präferenzen, Über mich.
import type { ReactNode } from 'react';
import { PageHead } from '../components';
import { navigate } from '../router';
import { Icon } from '../icons';

const PAGES: readonly { page: string; title: string; text: string; icon: ReactNode }[] = [
  { page: 'log', title: 'Tourenbuch', text: 'Deine Touren, Höhenmeter, Karte und Auswertung', icon: <Icon name="book" size={24} /> },
  { page: 'prefs', title: 'Präferenzen', text: 'Anreise · was die App gelernt hat · Backup', icon: <Icon name="sliders" size={24} /> },
  { page: 'me', title: 'Über mich', text: 'Sportarten, Niveau, Material, Kondition, Startpunkte', icon: <Icon name="profile" size={26} /> },
];

export function ProfileHub() {
  return (
    <>
      <PageHead overline="Profil" title="Du und deine Touren" />
      <nav className="hub-list" aria-label="Profil">
        {PAGES.map((p) => (
          <button key={p.page} type="button" className="hub-item" onClick={() => navigate('profile', { page: p.page })}>
            <span className="hub-icon" aria-hidden="true">
              {p.icon}
            </span>
            <span className="hub-text">
              <strong>{p.title}</strong>
              <span className="small muted">{p.text}</span>
            </span>
            <span className="hub-arrow">
              <Icon name="next" size={18} />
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
      <Icon name="back" size={16} /> Profil
    </button>
  );
}
