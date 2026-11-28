import { describe, expect, it } from 'vitest';
import { context } from '../engine/__fixtures__/scenario';
import { suggest } from '../engine/suggest';
import type { ScheduleItem } from '../engine/types';
import { activityHours, hoursText, kindLabel, placeName, suggestionTitle } from './title';

const sched = (start: number, end: number): ScheduleItem[] => [
  { time: start - 60, label: 'Abfahrt Zuhause', kind: 'depart' },
  { time: start, label: 'Start Aufstieg', kind: 'ascent' },
  { time: end, label: 'Zurück am Ausgangspunkt', kind: 'end' },
  { time: end + 60, label: 'Ankunft Zuhause', kind: 'home' },
];

describe('suggestion titles', () => {
  it('measures the time on site from the schedule', () => {
    expect(activityHours(sched(8 * 60, 13 * 60 + 20))).toBe(5.5);
    expect(activityHours(sched(8 * 60, 9 * 60))).toBe(1);
    // older plans without kinds: by wording
    expect(activityHours(sched(8 * 60, 12 * 60).map(({ kind: _k, ...i }) => i))).toBe(4);
    expect(hoursText(1.5)).toBe('ca. 1,5 h');
  });

  it('says what it is and how long', () => {
    expect(kindLabel({ activity: 'ski', slot: 'day' }, 7)).toBe('Skitag');
    expect(kindLabel({ activity: 'ski', slot: 'day' }, 3.5)).toBe('Halber Skitag');
    expect(kindLabel({ activity: 'ski_tour', slot: 'day' }, 3)).toBe('Kurze Skitour');
    expect(kindLabel({ activity: 'ski_tour', slot: 'day' }, 5)).toBe('Skitour');
    expect(kindLabel({ activity: 'ski_tour', slot: 'day' }, 8)).toBe('Lange Skitour');
    expect(kindLabel({ activity: 'snowshoe', slot: 'day' }, 2.5)).toBe('Kurze Schneeschuhwanderung');
    expect(kindLabel({ activity: 'snowshoe', slot: 'evening' }, 2)).toBe('Abendwanderung mit Schneeschuhen');
    expect(kindLabel({ activity: 'photo', slot: 'morning' }, 2)).toBe('Morgenwanderung');
    expect(kindLabel({ activity: 'photo', slot: 'evening' }, 2)).toBe('Abendwanderung');
  });

  it('drops words the kind already says', () => {
    expect(placeName('Furggelen-Schneeschuhtrail', 'snowshoe')).toBe('Furggelen');
    expect(placeName('Trail Flumserberg', 'snowshoe')).toBe('Flumserberg');
    expect(placeName('Oberbogme – Ab Steinenbrugg', 'ski_tour')).toBe('Oberbogme – Ab Steinenbrugg');
    expect(placeName('Savognin', 'ski')).toBe('Savognin');
  });

  it('every suggestion of the scenario gets a title starting with its kind', () => {
    const r = suggest(context());
    for (const s of [...r.suggestions, ...(r.planB ? [r.planB] : [])]) {
      const t = suggestionTitle(s);
      expect(t).toMatch(/^(Halber Skitag|Skitag|Kurze Skitour|Skitour|Lange Skitour|Abend-Skitour|Kurze Schneeschuhwanderung|Schneeschuhwanderung|Schneeschuhtour|Abendwanderung mit Schneeschuhen|Morgenwanderung|Abendwanderung) /);
    }
  });
});

describe('photo stop', () => {
  it('does not make the activity longer', () => {
    const s: ScheduleItem[] = [
      { time: 420, label: 'Abfahrt Zuhause', kind: 'depart' },
      { time: 510, label: 'Start Trail', kind: 'trail' },
      { time: 780, label: 'Zurück am Ausgangspunkt', kind: 'end' },
      { time: 960, label: 'Ankunft Fotospot X', kind: 'spot' },
      { time: 990, label: 'Sonnenuntergang', kind: 'photo' },
      { time: 1080, label: 'Ankunft Zuhause', kind: 'home' },
    ];
    expect(activityHours(s, 'snowshoe')).toBe(4.5);
    expect(activityHours(s)).toBe(8);
  });
});
