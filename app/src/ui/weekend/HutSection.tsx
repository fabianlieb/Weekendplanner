// Two-day plan: the hut (SAC page for opening times and booking) and the two routes.
import type { Candidate } from '../../engine/types';
import { Section } from '../components';

export function HutSection({ candidate }: { candidate: Candidate | undefined }) {
  const o = candidate?.overnight;
  if (!o) return null;
  return (
    <Section title="Hütte" aside={`${o.hut.elevation} m`}>
      <span className="small">
        <strong>{o.hut.name}</strong> · Samstag Aufstieg ({o.approach.elevationGain} Hm{o.approach.difficulty ? `, ${o.approach.difficulty}` : ''}), Übernachtung
        {o.tour ? `, Sonntag ${o.tour.name.split(' – ')[0]} (${o.tour.elevationGain} Hm${o.tour.difficulty ? `, ${o.tour.difficulty}` : ''}) und Abstieg` : ', Sonntag Abstieg'}.
      </span>
      <span className="small">Ob die Hütte bewartet ist, ob es einen Winterraum hat und ob Platz frei ist: auf der Hüttenseite prüfen und reservieren.</span>
      <span className="small">Am Samstagabend in der Hütte das Lawinenbulletin und das Wetter für Sonntag prüfen (Mobilnetz oder Hüttenwart).</span>
      <div className="row-wrap">
        {o.hut.link && (
          <a className="btn" href={o.hut.link} target="_blank" rel="noreferrer">
            Hütte (SAC)
          </a>
        )}
        {o.approach.link && (
          <a className="btn" href={o.approach.link} target="_blank" rel="noreferrer">
            Zustieg
          </a>
        )}
        {o.tour?.link && (
          <a className="btn" href={o.tour.link} target="_blank" rel="noreferrer">
            Tour ab Hütte
          </a>
        )}
      </div>
    </Section>
  );
}
