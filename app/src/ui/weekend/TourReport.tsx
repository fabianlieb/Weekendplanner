// «Tourenmeldung» (ski tours): WhatsApp message to a trusted person, «Bin zurück», and the short
// checklist before the start (ticked off per plan, stored on the device). Collapsible.
import { getDb } from '../../data/db';
import { setStartChecks } from '../../data/repositories';
import type { Candidate, PlanB, Suggestion } from '../../engine/types';
import { MiniIcon, type MiniIconName } from '../miniIcons';
import { backText, startChecklist, tourReportText, whatsappUrl } from '../tourReport';
import { useShareLink } from './ShareButton';

function checkIcon(item: string): MiniIconName {
  if (/LVS/.test(item)) return 'beacon';
  if (/Tourenmeldung|Handy/.test(item)) return 'phone';
  if (/bulletin/i.test(item)) return 'snow';
  if (/Stirnlampe/.test(item)) return 'lamp';
  return 'flag';
}

export function TourReport({
  s,
  candidate,
  weekend,
  checked,
  onChange,
}: {
  s: Suggestion | PlanB;
  candidate: Candidate | undefined;
  weekend: string;
  checked: readonly string[];
  onChange: () => void;
}) {
  const link = useShareLink(s, candidate);
  const items = startChecklist(s);
  const done = new Set(checked);
  const toggle = async (item: string) => {
    const next = new Set(done);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    await setStartChecks(getDb(), weekend, s.id, [...next]);
    onChange();
  };
  // Closed by default; stays open while the checklist is half done.
  return (
    <details className="more" id="tourenmeldung" open={done.size > 0 && done.size < items.length}>
      <summary>
        Tourenmeldung · {done.size} von {items.length}
      </summary>
      <div className="stack-sm">
        <span className="small">Schick einer Vertrauensperson Route, Parkplatz, Start und geplante Rückkehr. Den Kontakt wählst du in WhatsApp.</span>
        <div className="row-wrap">
          <a className="btn btn-dark grow" href={whatsappUrl(tourReportText(s, candidate, link))} target="_blank" rel="noreferrer" onClick={() => !done.has(items[0]!) && void toggle(items[0]!)}>
            Tourenmeldung (WhatsApp)
          </a>
          <a className="btn grow" href={whatsappUrl(backText(s))} target="_blank" rel="noreferrer">
            Bin zurück
          </a>
        </div>
        <div className="pack-list" aria-label="Vor dem Start">
          {items.map((item) => (
            <label key={item} className="check">
              <input type="checkbox" checked={done.has(item)} onChange={() => void toggle(item)} />
              <span className={`pack-icon${done.has(item) ? ' muted' : ''}`}>
                <MiniIcon name={checkIcon(item)} />
              </span>
              <span className={done.has(item) ? 'muted' : ''}>{item}</span>
            </label>
          ))}
        </div>
      </div>
    </details>
  );
}
