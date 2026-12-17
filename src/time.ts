// Time under the time rule, as functions on the string forms of `types/time.ts`.

import type { Date, TimeOfDay, TimeStamp } from '../types/index.ts';

const TIME = /^(\d{2}):(\d{2}):(\d{2})([+-])(\d{2}):(\d{2})$/;

/** Seconds since midnight of a time of day, corrected by its offset so that two times with different offsets compare truly (the value may be negative or past a day around midnight); NaN when the text is not a time of day. */
export function secondsOfDay(time: TimeOfDay): number {
  const m = TIME.exec(time);
  if (m === null) {
    return Number.NaN;
  }
  const sign = m[4] === '-' ? -1 : 1;
  const offset = sign * (Number(m[5]) * 3600 + Number(m[6]) * 60);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) - offset;
}

/** The time of day part of a time stamp (`YYYY-MM-DDTHH:MM:SS+HH:MM`), '' when the text is not a time stamp. */
export function timeOf(stamp: TimeStamp): TimeOfDay {
  return stamp.length === 25 ? stamp.slice(11) : '';
}

/** The date part of a time stamp, '' when the text is not a time stamp. */
export function dateOf(stamp: TimeStamp): Date {
  return stamp.length === 25 ? stamp.slice(0, 10) : '';
}

/** A time stamp from a date and a time of day: `YYYY-MM-DDTHH:MM:SS+HH:MM`. */
export function stampOf(date: Date, time: TimeOfDay): TimeStamp {
  return date + 'T' + time;
}

/** Seconds from a time of day to a later one on the same day (negative around midnight becomes a day less); 0 when either text is not a time. */
export function secondsBetween(earlier: TimeOfDay, later: TimeOfDay): number {
  const a = secondsOfDay(earlier);
  const b = secondsOfDay(later);
  if (Number.isNaN(a) || Number.isNaN(b)) {
    return 0;
  }
  return b - a >= 0 ? b - a : b - a + 86400;
}

/** The date of a reading the frame shows at `now`: the date of `now`, or the day before when the reading's time of day is later than the time of `now` (a reading taken before midnight). */
export function readingDate(now: TimeStamp, taken: TimeOfDay): Date {
  const today = dateOf(now);
  const a = secondsOfDay(taken);
  const b = secondsOfDay(timeOf(now));
  if (Number.isNaN(a) || Number.isNaN(b) || a <= b) {
    return today;
  }
  const day = new Date(today + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

const STAMP_SPACE = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2})$/;

/** A time stamp in the type's form (`T` between date and time) from the frame's form (a space between date and time); '' when the text is neither. */
export function normalizeStamp(text: string): TimeStamp {
  const m = STAMP_SPACE.exec(text.trim());
  return m === null ? '' : m[1] + 'T' + m[2];
}
