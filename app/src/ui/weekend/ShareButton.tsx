// Share a plan as a link (iOS share sheet; elsewhere copied to the clipboard).
import { packingList } from '../../engine/packing';
import { DAY_LABEL } from '../../engine/texts';
import type { Candidate, PlanB, Suggestion } from '../../engine/types';
import { showToast } from '../components';
import { dayWithDate } from '../format';
import { navigationTarget } from '../geo';
import { sharedPlanFrom } from '../share';
import { encodeLine, parseGpx } from '../../data/tracks';
import { encodeCompact, encodeCompactPlain, shortShareUrl } from '../shareCompact';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../icons';

/**
 * Short link to the plan (with the route). The compressed link is prepared in advance, so a share
 * sheet can open right on the tap; until then the uncompressed link is returned.
 */
export function useShareLink(s: Suggestion | PlanB, candidate: Candidate | undefined): string {
  const plan = useMemo(() => {
    const nav = candidate ? navigationTarget(candidate) : undefined;
    // Route: a catalogue line travels as a reference; an own GPX file as a simplified line.
    const ownLines = candidate?.gpx ? parseGpx(candidate.gpx) : [];
    const route = candidate
      ? ownLines.length
        ? { line: encodeLine(ownLines), summit: { lat: candidate.summit.lat, lon: candidate.summit.lon } }
        : candidate.track
          ? { track: candidate.track, summit: { lat: candidate.summit.lat, lon: candidate.summit.lon } }
          : undefined
      : undefined;
    return sharedPlanFrom(s, dayWithDate(s.day, s.date), packingList(s, candidate), nav ? { ...nav.point, label: nav.label } : undefined, route);
  }, [s, candidate]);
  const [ready, setReady] = useState<string>();
  useEffect(() => {
    let alive = true;
    void encodeCompact(plan).then((data) => alive && setReady(shortShareUrl(data, window.location.href)));
    return () => {
      alive = false;
    };
  }, [plan]);
  return ready ?? shortShareUrl(encodeCompactPlain(plan), window.location.href);
}

export function ShareButton({ s, candidate, tall = false }: { s: Suggestion | PlanB; candidate: Candidate | undefined; tall?: boolean }) {
  const url = useShareLink(s, candidate);

  const share = async () => {
    const title = `${s.activityLabel}: ${s.candidateName}`;
    const text = `${title}, ${DAY_LABEL[s.day]}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link kopiert.');
    } catch {
      window.prompt('Link zum Kopieren:', url);
    }
  };

  return (
    <button type="button" className={`btn btn-icon${tall ? ' tall' : ''}`} aria-label="Plan teilen" title="Plan teilen" onClick={() => void share()}>
      <Icon name="share" size={24} />
    </button>
  );
}
