// Light at the destination as one line: all events of the plan, or (on the day itself) the next ones.
import type { Candidate, Suggestion } from '../../engine/types';
import { lightPlace, lightPoint, lightText, planLight, upcomingLight } from '../light';
import { MiniIcon } from '../miniIcons';

export function LightLine({ s, candidate, now }: { s: Pick<Suggestion, 'date' | 'slot' | 'activity' | 'overnight'>; candidate: Candidate | undefined; now?: number }) {
  if (!candidate) return null;
  const all = planLight(s, lightPoint(candidate));
  const events = now === undefined ? all : upcomingLight(all, now);
  if (!events.length) return null;
  const evening = events[0]!.time % (24 * 60) >= 12 * 60;
  return (
    <span className="small icon-line light-line">
      <MiniIcon name={evening ? 'sunset' : 'sunrise'} />
      <span>
        Licht {lightPlace(s, candidate)}: {events.map(lightText).join(' · ')}
      </span>
    </span>
  );
}
