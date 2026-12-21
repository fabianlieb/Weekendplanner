// Webcam links (public/catalog/webcams.json, precached): from OpenStreetMap, refreshed monthly.

import type { Webcam } from '../engine/webcams';

export const WEBCAM_ATTRIBUTION = '© OpenStreetMap-Mitwirkende';

let cached: Promise<Webcam[]> | undefined;

/** Without the file: no links, the map link still works. */
export function loadWebcams(fetchFn: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }> = (u) => fetch(u)): Promise<Webcam[]> {
  cached ??= (async () => {
    try {
      const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
      const r = await fetchFn(`${base}catalog/webcams.json`);
      const list = r.ok ? ((await r.json()) as { webcams?: Webcam[] }).webcams : undefined;
      return (list ?? []).filter((w) => /^https:\/\//.test(w.u));
    } catch {
      cached = undefined; // try again next time
      return [];
    }
  })();
  return cached;
}
