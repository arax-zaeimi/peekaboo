// Days, weeks and months in local time, for the reports. Persian readers get Persian (solar)
// months and weeks that start on Saturday; everyone else gets calendar months and Sunday weeks.

export type PeriodKind = 'day' | 'week' | 'month';
export type Calendar = 'gregorian' | 'persian';
/** From `from` up to, but not including, `to`. Both are local midnights. */
export interface Range { from: number; to: number }

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Calendar days, so the step is right across daylight-saving changes. */
export function addDays(ts: number, n: number): number {
  const d = new Date(ts);
  d.setDate(d.getDate() + n);
  return startOfDay(d.getTime());
}

const persian = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { day: 'numeric' });
/** The day of the Persian month. */
const persianDay = (ts: number) => Number(persian.formatToParts(ts).find((p) => p.type === 'day')!.value);

/** The day, week or month that holds `ts`. */
export function periodRange(kind: PeriodKind, ts: number, calendar: Calendar = 'gregorian'): Range {
  const day = startOfDay(ts);
  if (kind === 'day') return { from: day, to: addDays(day, 1) };
  if (kind === 'week') {
    const first = calendar === 'persian' ? 6 : 0;
    const from = addDays(day, -((new Date(day).getDay() - first + 7) % 7));
    return { from, to: addDays(from, 7) };
  }
  if (calendar === 'persian') {
    const from = addDays(day, 1 - persianDay(day));
    let to = addDays(from, 29); // Persian months have 29 to 31 days.
    while (persianDay(to) !== 1) to = addDays(to, 1);
    return { from, to };
  }
  const d = new Date(day);
  return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() };
}

/** Every day of a range, as local midnights. */
export function daysIn(r: Range): number[] {
  const out: number[] = [];
  for (let d = r.from; d < r.to; d = addDays(d, 1)) out.push(d);
  return out;
}
