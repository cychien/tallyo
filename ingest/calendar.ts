/**
 * Local time for a site's timezone, the one implementation every deployable uses: the app resolves
 * report windows with it, edge publishes each site's calendar from it (site_calendars, from which
 * ClickHouse stamps `local_day`), and the pipeline cuts retention on its local midnights. One tz
 * database (the runtime's Intl) for all of them, so a window, a stamped row and a retention cut agree
 * on where a local day begins.
 */

/** The local date (YYYY-MM-DD) of an instant in a timezone. */
export function localDate(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The UTC instant of local midnight starting `date` in `timezone`, DST-safe. */
export function localMidnight(date: string, timezone: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const naive = Date.UTC(y, m - 1, d);
  let instant = naive - offsetMs(new Date(naive), timezone);
  instant = naive - offsetMs(new Date(instant), timezone);
  return new Date(instant);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Milliseconds the timezone's wall clock is ahead of UTC at an instant, to the second. */
export function offsetMs(instant: Date, timezone: string): number {
  const parts = wallClock(timezone).formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

const wallClocks = new Map<string, Intl.DateTimeFormat>();

function wallClock(timezone: string): Intl.DateTimeFormat {
  let format = wallClocks.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    wallClocks.set(timezone, format);
  }
  return format;
}

/** One stretch of constant UTC offset: [validFrom, validTo), offset in seconds east of UTC. */
export interface CalendarInterval {
  readonly validFrom: Date;
  readonly validTo: Date;
  readonly offsetSeconds: number;
}

/** The span every published calendar covers, so every event a site can hold falls in one interval. */
export const CALENDAR_FROM = new Date("2000-01-01T00:00:00Z");
export const CALENDAR_TO = new Date("2100-01-01T00:00:00Z");

const DAY_MS = 86_400_000;

/**
 * The timezone's offsets over [from, to) as consecutive intervals split at every transition (DST,
 * rule changes, 30- and 45-minute zones alike), each transition found to the second. Assumes at most
 * one transition a day, which every zone in the tz database meets.
 */
export function calendarIntervals(timezone: string, from: Date, to: Date): readonly CalendarInterval[] {
  const intervals: CalendarInterval[] = [];
  let start = from.getTime();
  let offset = offsetMs(from, timezone);
  for (let day = start; day < to.getTime(); day += DAY_MS) {
    const next = Math.min(day + DAY_MS, to.getTime());
    if (offsetMs(new Date(next), timezone) === offset) continue;
    let low = day;
    let high = next;
    while (high - low > 1000) {
      const middle = low + Math.floor((high - low) / 2000) * 1000;
      if (offsetMs(new Date(middle), timezone) === offset) low = middle;
      else high = middle;
    }
    intervals.push({ validFrom: new Date(start), validTo: new Date(high), offsetSeconds: offset / 1000 });
    start = high;
    offset = offsetMs(new Date(high), timezone);
  }
  intervals.push({ validFrom: new Date(start), validTo: to, offsetSeconds: offset / 1000 });
  return intervals;
}
