// Webcams near the destination: links only, the pictures open on their own pages.

import { WEBCAM_ATTRIBUTION, loadWebcams } from '../../data/webcams';
import { nearestWebcams, windyWebcamsUrl } from '../../engine/webcams';
import type { Candidate } from '../../engine/types';
import { Section, useAsync } from '../components';
import { Icon } from '../icons';

const distance = (km: number) => (km < 1 ? '< 1 km' : `${Math.round(km)} km`);

export function WebcamSection({ candidate }: { candidate: Pick<Candidate, 'id' | 'valley' | 'summit'> | undefined }) {
  const { data } = useAsync(async () => (candidate ? nearestWebcams(candidate, await loadWebcams()) : []), [candidate?.id]);
  if (!candidate || !data) return null;
  return (
    <Section title="Webcams">
      <div>
        {data.map((w) => (
          <a key={w.u} className="link-row" href={w.u} target="_blank" rel="noreferrer">
            <Icon name="camera" size={18} />
            <span>{w.n}</span>
            <span className="tiny muted">{distance(w.km)}</span>
            <Icon name="next" size={16} />
          </a>
        ))}
        <a className="link-row" href={windyWebcamsUrl(candidate.summit)} target="_blank" rel="noreferrer">
          <Icon name="topo" size={18} />
          <span>{data.length ? 'Weitere auf der Karte' : 'Webcams auf der Karte'}</span>
          <span className="tiny muted">Windy</span>
          <Icon name="next" size={16} />
        </a>
      </div>
      {data.length > 0 && <span className="tiny muted">Links: {WEBCAM_ATTRIBUTION}. Entfernung in Luftlinie; die Webcam kann ein anderes Tal zeigen.</span>}
    </Section>
  );
}
