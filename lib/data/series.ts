import { fmtMonthShort, monthKey } from "@/lib/dates";

/** Sorts rows into the given months by a date on each row. Rows outside the months are dropped. */
export function bucketByMonth<T>(rows: T[], months: Date[], at: (row: T) => Date | null | undefined): { month: Date; label: string; rows: T[] }[] {
  const buckets = new Map(months.map((month) => [monthKey(month), { month, label: fmtMonthShort(month), rows: [] as T[] }]));
  for (const row of rows) {
    const date = at(row);
    if (date) buckets.get(monthKey(date))?.rows.push(row);
  }
  return [...buckets.values()];
}

export const sum = <T,>(rows: T[], value: (row: T) => number | null | undefined): number => rows.reduce((total, row) => total + (value(row) ?? 0), 0);
