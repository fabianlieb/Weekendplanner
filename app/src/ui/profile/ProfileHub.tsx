// «Profil»: three pages – Tourenbuch, Präferenzen, Über mich.
import type { ReactNode } from 'react';
import { PageHead } from '../components';
import { BookIcon, ProfileIcon, SlidersIcon } from '../icons';
import { navigate } from '../router';

const PAGES: readonly { page: string; title: string; text: string; icon: ReactNode }[] = [
  { page: 'log', title: 'Tourenbuch', text: 'Deine Touren, Höhenmeter, Karte und Auswertung', icon: <BookIcon /> },
  { page: 'prefs', title: 'Präferenzen', text: 'Anreise · was die App gelernt hat · Backup', icon: <SlidersIcon /> },
  { page: 'me', title: 'Über mich', text: 'Sportarten, Niveau, Material, Kondition, Startpunkte', icon: <ProfileIcon size={26} /> },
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
