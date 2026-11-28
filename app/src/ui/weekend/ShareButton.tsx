// Share a plan as a link (iOS share sheet; elsewhere copied to the clipboard).
import { packingList } from '../../engine/packing';
import { DAY_LABEL } from '../../engine/texts';
import type { Candidate, PlanB, Suggestion } from '../../engine/types';
import { showToast } from '../components';
import { dayWithDate } from '../format';
import { navigationTarget } from '../geo';
import { ShareIcon } from '../icons';
import { sharedPlanFrom } from '../share';
import { encodeLine, parseGpx } from '../../data/tracks';
import { encodeCompact, encodeCompactPlain, shortShareUrl } from '../shareCompact';
import { useEffect, useMemo, useState } from 'react';

export function ShareButton({ s, candidate, tall = false }: { s: Suggestion | PlanB; candidate: Candidate | undefined; tall?: boolean }) {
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
  // The compressed short link is prepared in advance: the share sheet must open right on the tap.
  const [ready, setReady] = useState<string>();
  useEffect(() => {
    let alive = true;
    void encodeCompact(plan).then((data) => alive && setReady(shortShareUrl(data, window.location.href)));
    return () => {
      alive = false;
    };
  }, [plan]);

  const share = async () => {
    const url = ready ?? shortShareUrl(encodeCompactPlain(plan), window.location.href);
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
      <ShareIcon />
    </button>
  );
}
