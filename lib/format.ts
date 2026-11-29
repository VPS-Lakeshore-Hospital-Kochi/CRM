const inrFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat("en-IN");

/** ₹12,34,567 */
export function inr(value: number | null | undefined): string {
  if (value == null) return "—";
  return `₹${inrFmt.format(Math.round(value))}`;
}

/** ₹4,500 · ₹1.2 L · ₹3.45 Cr — how the teams quote money. */
export function inrCompact(value: number | null | undefined): string {
  if (value == null) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7, 2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5, 1)} L`;
  return `${sign}₹${inrFmt.format(Math.round(abs))}`;
}

function trim(n: number, digits: number): string {
  return n.toFixed(digits).replace(/\.?0+$/, "");
}

export function num(value: number | null | undefined): string {
  return value == null ? "—" : numFmt.format(value);
}

/** A share as a whole-number percentage; "—" when there is nothing to divide by. */
export function pct(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}

export function initials(name: string): string {
  const parts = name.replace(/^(dr|mr|mrs|ms)\.?\s+/i, "").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
