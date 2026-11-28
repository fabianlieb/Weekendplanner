import { describe, expect, it } from 'vitest';
import { fetchPlaceImage, languagesFor, nameKeys, nameRank, normalize, pickPage } from './placeImages';
import { readFileSync } from 'node:fs';
import { buildGpx, fetchCatalogTrack, gpxFileName, guruMapsUrl, hasTrack, parseGpx, publicGpxUrl, swisstopoAppUrl, thin } from './tracks';
// @ts-expect-error plain JS module shared with the catalogue build script
import { gpxFileName as libGpxFileName } from '../../scripts/catalog-lib.mjs';

describe('place pictures', () => {
  it('derives name keys without generic words', () => {
    expect(normalize('Säntis (Berg)')).toBe('santis');
    expect(nameKeys('Pizol – Ab Skigebiet Pizol')).toEqual(['pizol']);
    expect(nameKeys('Trail Flumserberg')).toEqual(['trail flumserberg', 'flumserberg']);
    expect(nameKeys('Davos Klosters – Parsenn')).toEqual(['davos klosters']);
  });

  it('only accepts a page whose title matches the place, with a photo', () => {
    const pages = [
      { title: 'Flums', pageimage: 'Flums_Osten.jpg', thumbnail: { source: 'a' }, index: 1 },
      { title: 'Flumserberg', pageimage: 'Churfirsten_vom_Maschgenkamm.jpg', thumbnail: { source: 'b' }, index: 3 },
      { title: 'Walenstadt', pageimage: 'Walenstadt.jpg', thumbnail: { source: 'c' }, index: 2 },
    ];
    expect(pickPage(pages, 'Trail Flumserberg')?.title).toBe('Flumserberg');
    expect(pickPage(pages, 'Fronalpstock')).toBeUndefined();
    // maps and drawings are not used
    expect(pickPage([{ title: 'Appenzeller Alpen', pageimage: 'Appenzeller_Alpen.png', thumbnail: { source: 'x' } }], 'Appenzeller Alpen')).toBeUndefined();
    // «Altmann (Berg)» matches «Altmann»
    expect(pickPage([{ title: 'Altmann (Berg)', pageimage: 'A.JPG', thumbnail: { source: 'x' } }], 'Altmann')?.title).toBe('Altmann (Berg)');
  });

  it('fetches picture with author and licence; nothing if no match', async () => {
    const calls: string[] = [];
    const fake = async (url: string) => {
      calls.push(url);
      const body = url.includes('generator=geosearch')
        ? { query: { pages: { 1: { title: 'Säntis', pageimage: 'Saentis.jpg', thumbnail: { source: 'https://upload.example/s.jpg' }, index: 0 } } } }
        : { query: { pages: { 2: { imageinfo: [{ descriptionurl: 'https://commons.example/File:S.jpg', extmetadata: { Artist: { value: '<a href="x">Jane Doe</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] } } } };
      return { ok: true, json: async () => body };
    };
    const img = await fetchPlaceImage({ name: 'Säntis', summit: { lat: 47.2494, lon: 9.3433, elevation: 2502 } }, fake);
    expect(img).toMatchObject({ url: 'https://upload.example/s.jpg', title: 'Säntis', artist: 'Jane Doe', license: 'CC BY-SA 4.0' });
    expect(calls[0]).toContain('ggscoord=47.2494%7C9.3433');
    expect(await fetchPlaceImage({ name: 'Unbekannt', summit: { lat: 47, lon: 9, elevation: 0 } }, fake)).toBeUndefined();
  });
});

describe('GPS tracks', () => {
  const gpx = `<?xml version="1.0"?><gpx><trk><name>T</name><trkseg>
    <trkpt lat="46.9" lon="9.4"><ele>1500</ele></trkpt>
    <trkpt lat='46.91' lon='9.41'/>
    <trkpt lat="46.92" lon="9.42"></trkpt>
  </trkseg></trk></gpx>`;

  it('reads and writes GPX', () => {
    const lines = parseGpx(gpx);
    expect(lines).toEqual([[[46.9, 9.4], [46.91, 9.41], [46.92, 9.42]]]);
    const out = buildGpx('Pizol & Co', { lines, source: 'swisstopo/SAC' });
    expect(out).toContain('<name>Pizol &amp; Co</name>');
    expect(out).toContain('copyright author="swisstopo/SAC"');
    expect(parseGpx(out)).toEqual(lines.map((l) => l.map(([a, b]) => [Number(a.toFixed(6)), Number(b.toFixed(6))])));
    expect(parseGpx('<gpx/>')).toEqual([]);
  });

  it('thins long tracks but keeps the ends', () => {
    const long = [Array.from({ length: 2000 }, (_, i) => [46 + i / 1e4, 9] as [number, number])];
    const t = thin(long, 500);
    expect(t[0]!.length).toBeLessThanOrEqual(501);
    expect(t[0]![0]).toEqual(long[0]![0]);
    expect(t[0]!.at(-1)).toEqual(long[0]!.at(-1));
  });

  it('loads a catalogue route line from geo.admin (LV95 → WGS84)', async () => {
    let asked = '';
    const fake = async (url: string) => {
      asked = url;
      return { ok: true, json: async () => ({ feature: { geometry: { type: 'MultiLineString', coordinates: [[[2600000, 1200000], [2601000, 1201000]]] } } }) };
    };
    const t = await fetchCatalogTrack({ layer: 'ch.swisstopo-karto.skitouren', featureId: '{abc}' }, 'swisstopo/SAC', fake);
    expect(asked).toContain('/MapServer/ch.swisstopo-karto.skitouren/%7Babc%7D?geometryFormat=geojson&sr=2056');
    expect(t?.lines[0]?.[0]?.[0]).toBeCloseTo(46.951, 3);
    expect(t?.source).toBe('swisstopo/SAC');
    expect(hasTrack({ gpx: undefined, track: undefined })).toBe(false);
  });
});

describe('open a route in a map app', () => {
  const track = { layer: 'ch.swisstopo-karto.skitouren', featureId: '{0014bf39-d511-496c-a778-33b9bfb62510}' };
  const base = 'https://fabianlieb.github.io/Weekendplanner/';

  it('uses the same GPX file name as the build script', () => {
    expect(gpxFileName(track)).toBe('skitouren-0014bf39-d511-496c-a778-33b9bfb62510.gpx');
    expect(gpxFileName(track)).toBe(libGpxFileName(track));
    const astra = { layer: 'ch.astra.schneeschuhwanderwege', featureId: '818' };
    expect(gpxFileName(astra)).toBe(libGpxFileName(astra));
  });

  it('has a public GPX only for catalogue route lines', () => {
    expect(publicGpxUrl({ track }, base)).toBe(`${base}catalog/gpx/skitouren-0014bf39-d511-496c-a778-33b9bfb62510.gpx`);
    expect(publicGpxUrl({ track, gpx: '<gpx/>' }, base)).toBeUndefined();
    expect(publicGpxUrl({}, base)).toBeUndefined();
    expect(publicGpxUrl(undefined, base)).toBeUndefined();
  });

  it('builds the swisstopo route link like the swisstopo instructions', () => {
    expect(swisstopoAppUrl('https://cms.geo.admin.ch/fmc/Riederhorn.gpx')).toBe('https://swisstopo.app/u/aHR0cHM6Ly9jbXMuZ2VvLmFkbWluLmNoL2ZtYy9SaWVkZXJob3JuLmdweA');
    expect(guruMapsUrl('https://x.example/a.gpx')).toBe('guru://open?url=https://x.example/a.gpx');
  });

  it('gives a link without + or / for every catalogue route', () => {
    const entries = (JSON.parse(readFileSync('public/catalog/routes.json', 'utf8')) as { entries: { track?: typeof track }[] }).entries;
    const bad = entries.filter((e) => e.track && /[+/]/.test(swisstopoAppUrl(publicGpxUrl(e, base)!).slice('https://swisstopo.app/u/'.length)));
    expect(entries.filter((e) => e.track).length).toBeGreaterThan(3000);
    expect(bad).toEqual([]);
  });
});

describe('more picture sources', () => {
  it('matches names as words or word starts, and picks article languages by region', () => {
    expect(nameRank('Furggelenstock', 'Furggelen-Schneeschuhtrail')).toBe(1);
    expect(nameRank('Bahnhof Rigi Kulm', 'Rigi Kulm')).toBe(1);
    expect(nameRank('Pizol', 'Pizol – Ab Skigebiet Pizol')).toBe(3);
    expect(nameRank('Wägitalersee', 'Chli Aubrig')).toBe(0);
    expect(languagesFor({ lat: 46.49, lon: 7.03 })).toEqual(['fr', 'de', 'en']);
    expect(languagesFor({ lat: 46.3, lon: 8.8 })).toEqual(['it', 'de', 'en']);
    expect(languagesFor({ lat: 47.0, lon: 9.4 })).toEqual(['de', 'fr', 'en']);
  });

  /** Fake Wikimedia: no Wikipedia match, a Wikidata item «Furggelenstock» with an image, Commons files. */
  const fakeWm = (opts: { wikidata: boolean }) => async (url: string) => {
    const u = new URL(url);
    const p = u.searchParams;
    let body: unknown = {};
    if (u.host.endsWith('wikipedia.org') && p.get('generator') === 'geosearch') body = { query: { pages: { 1: { title: 'Oberiberg', pageimage: 'O.jpg', thumbnail: { source: 'x' } } } } };
    else if (u.host === 'www.wikidata.org' && p.get('list') === 'geosearch') body = { query: { geosearch: opts.wikidata ? [{ title: 'Q1' }, { title: 'Q2' }] : [] } };
    else if (u.host === 'www.wikidata.org' && p.get('props') === 'labels') body = { entities: { Q1: { id: 'Q1', labels: { de: { value: 'Oberiberg' } } }, Q2: { id: 'Q2', labels: { de: { value: 'Furggelenstock' } } } } };
    else if (u.host === 'www.wikidata.org' && p.get('props') === 'claims') body = { entities: { Q2: { claims: { P18: [{ mainsnak: { datavalue: { value: 'Furggelenstock aus SW.jpg' } } }] } } } };
    else if (u.host === 'commons.wikimedia.org' && p.get('list') === 'geosearch')
      body = {
        query: {
          geosearch: [
            { title: 'File:Oberiberg - Swisstopo colour aerial photograph 1.jpg', dist: 100 },
            { title: 'File:Kirche Oberiberg.jpg', dist: 200 },
            { title: 'File:Blick vom Grat.jpg', dist: 400 },
          ],
        },
      };
    else if (u.host === 'commons.wikimedia.org' && p.get('prop') === 'imageinfo') {
      const pages = (p.get('titles') ?? '').split('|').map((t, i) => [
        i,
        { title: t, imageinfo: [{ thumburl: `https://upload.example/${i}.jpg`, width: 4000, height: 2600, mime: 'image/jpeg', descriptionurl: `https://commons.example/${i}`, extmetadata: { Artist: { value: 'A' }, LicenseShortName: { value: 'CC BY 4.0' } } }] },
      ]);
      body = { query: { pages: Object.fromEntries(pages) } };
    }
    return { ok: true, json: async () => body };
  };

  it('takes the Wikidata image of a matching item', async () => {
    const img = await fetchPlaceImage({ name: 'Furggelen-Schneeschuhtrail', summit: { lat: 47.03, lon: 8.75, elevation: 1500 } }, fakeWm({ wikidata: true }));
    expect(img).toMatchObject({ source: 'wikidata', title: 'Furggelenstock', file: 'Furggelenstock aus SW.jpg', license: 'CC BY 4.0' });
  });

  it('else a Commons landscape photo close by – no aerial photos or churches', async () => {
    const img = await fetchPlaceImage({ name: 'Furggelen-Schneeschuhtrail', summit: { lat: 47.03, lon: 8.75, elevation: 1500 } }, fakeWm({ wikidata: false }));
    expect(img).toMatchObject({ source: 'commons', near: true, file: 'Blick vom Grat.jpg' });
  });

  it('offline: throws instead of returning «no picture»', async () => {
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(fetchPlaceImage({ name: 'X', summit: { lat: 47, lon: 9, elevation: 0 } }, offline)).rejects.toThrow();
  });
});

describe('rate limits', () => {
  it('an error answer (429) is not taken as «no picture»', async () => {
    const limited = async () => ({ ok: false, json: async () => ({}) });
    await expect(fetchPlaceImage({ name: 'X', summit: { lat: 47, lon: 9, elevation: 0 } }, limited)).rejects.toThrow();
  });
});

describe('route line direction', () => {
  it('runs from the start: a line drawn from the summit is turned round', async () => {
    const { orientTrack } = await import('./tracks');
    const down = { lines: [[[46.95, 9.0], [46.94, 9.0]], [[46.94, 9.0], [46.93, 9.0]]] as [number, number][][], source: 'swisstopo/SAC' };
    const valley = { lat: 46.93, lon: 9.0 };
    const up = orientTrack(down, valley);
    expect(up.lines[0]![0]).toEqual([46.93, 9.0]);
    expect(up.lines.at(-1)!.at(-1)).toEqual([46.95, 9.0]);
    expect(orientTrack(up, valley)).toBe(up);
  });
});
