// The schedule as a list; a two-day plan (times on into the next day) gets a heading per day.
import { Fragment } from 'react';
import { addDays, formatTime } from '../../engine/util';
import type { IsoDate, ScheduleItem, TravelMode } from '../../engine/types';
import { dayWithDate } from '../format';
import { MiniIcon } from '../miniIcons';
import { scheduleIcon } from '../WeatherChips';

const NEXT_DAY = 24 * 60;

export function ScheduleList({ items, date, mode, icons = true }: { items: readonly ScheduleItem[]; date: IsoDate; mode?: TravelMode | undefined; icons?: boolean }) {
  const firstNext = items.findIndex((i) => i.time >= NEXT_DAY);
  const heading = (k: number) => (firstNext < 0 ? undefined : k === 0 ? dayWithDate('sat', date) : k === firstNext ? dayWithDate('sun', addDays(date, 1)) : undefined);
  return (
    <ol className="schedule">
      {items.map((i, k) => (
        <Fragment key={`${i.time}-${i.label}`}>
          {heading(k) && (
            <li className="schedule-day">
              {heading(k)}
            </li>
          )}
          <li>
            <span className="time">{formatTime(i.time)}</span>
            {icons && <MiniIcon name={scheduleIcon(i, mode)} />}
            <span>{i.label}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
