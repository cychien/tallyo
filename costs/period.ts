export type Basis = "invoice" | "list price" | "allocated" | "estimate";

export type CostLine = { provider: string; item: string; usd: number; basis: Basis; note?: string };

export type Period = { month: string; start: Date; end: Date };

/** A calendar month in UTC, ending now while it is still running. */
export function period(month: string, now = new Date()): Period {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Month must look like 2026-11, got ${month}`);
  const start = new Date(`${month}-01T00:00:00Z`);
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { month, start, end: next < now ? next : now };
}

export const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** The exclusive day bound of a period, so a month still running includes today. */
export const untilDate = (end: Date) => isoDate(new Date(Math.ceil(end.getTime() / 86_400_000) * 86_400_000));

/** The calendar month before the one `now` falls in, as YYYY-MM. */
export const previousMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
