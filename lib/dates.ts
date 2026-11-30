/**
 * The hospital works in Indian Standard Time; the server may not. Every "today", "this month"
 * and every date a person types is interpreted in IST here, never in the server's zone.
 */
export const TZ = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 3600_000;
export const DAY_MS = 86_400_000;

/** Calendar fields of an instant, as a clock in Kochi shows them. */
export function istParts(d: Date) {
  const s = new Date(d.getTime() + IST_OFFSET_MS);
  return {
    year: s.getUTCFullYear(),
    month: s.getUTCMonth(),
    day: s.getUTCDate(),
    hour: s.getUTCHours(),
    minute: s.getUTCMinutes(),
    weekday: s.getUTCDay(),
  };
}

/** The instant at which an IST wall-clock time occurs. Out-of-range months and days roll over. */
export function istDate(year: number, month: number, day = 1, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month, day, hour, minute) - IST_OFFSET_MS);
}

export function startOfDay(d: Date, offsetDays = 0): Date {
  const p = istParts(d);
  return istDate(p.year, p.month, p.day + offsetDays);
}

export function startOfMonth(d: Date, offsetMonths = 0): Date {
  const p = istParts(d);
  return istDate(p.year, p.month + offsetMonths, 1);
}

/** "2026-11" */
export function monthKey(d: Date): string {
  const p = istParts(d);
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}`;
}

/** The first instant of the month named by a "YYYY-MM" key, or null when it is not one. */
export function parseMonthKey(key: string | undefined | null): Date | null {
  const m = /^(\d{4})-(\d{2})$/.exec(key ?? "");
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return istDate(Number(m[1]), month - 1, 1);
}

/** The last `count` months ending with the month of `end`, oldest first. */
export function lastMonths(end: Date, count: number): Date[] {
  return Array.from({ length: count }, (_, i) => startOfMonth(end, i - count + 1));
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const monthFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, month: "short", year: "numeric" });
const monthShortFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });

export function fmtDate(d: Date | null | undefined): string {
  return d ? dateFmt.format(d) : "—";
}
export function fmtShortDate(d: Date | null | undefined): string {
  return d ? shortFmt.format(d) : "—";
}
export function fmtDateTime(d: Date | null | undefined): string {
  return d ? `${shortFmt.format(d)}, ${timeFmt.format(d).toLowerCase()}` : "—";
}
export function fmtMonth(d: Date): string {
  return monthFmt.format(d);
}
export function fmtMonthShort(d: Date): string {
  return monthShortFmt.format(d);
}
export function fmtWeekday(d: Date): string {
  return weekdayFmt.format(d);
}

/** Whole IST calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);
}

/** "today", "yesterday", "5 days ago", "in 3 days" — by calendar day in IST. */
export function fmtRelativeDay(d: Date | null | undefined, now: Date): string {
  if (!d) return "—";
  const diff = daysBetween(now, d);
  if (diff === 0) return "today";
  if (diff === -1) return "yesterday";
  if (diff === 1) return "tomorrow";
  if (diff < 0) return `${-diff} days ago`;
  return `in ${diff} days`;
}

/** Value for <input type="date">. */
export function dateInputValue(d: Date | null | undefined): string {
  if (!d) return "";
  const p = istParts(d);
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Value for <input type="datetime-local">. */
export function dateTimeInputValue(d: Date | null | undefined): string {
  if (!d) return "";
  const p = istParts(d);
  return `${dateInputValue(d)}T${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** Reads "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" as IST. Null when empty or malformed. */
export function parseDateInput(value: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value ?? "");
  if (!m) return null;
  const d = istDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  return Number.isNaN(d.getTime()) ? null : d;
}
