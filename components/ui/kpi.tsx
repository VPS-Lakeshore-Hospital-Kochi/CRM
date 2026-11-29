import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

type KpiTone = "default" | "good" | "warn" | "crit" | "accent";

const VALUE_TONE: Record<KpiTone, string> = {
  default: "text-navy",
  good: "text-good",
  warn: "text-warn",
  crit: "text-crit",
  accent: "text-crimson",
};

/** A headline number. `sub` explains it; `foot` carries a target bar or comparison. */
export function KpiTile({
  label,
  value,
  sub,
  foot,
  tone = "default",
  href,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  foot?: ReactNode;
  tone?: KpiTone;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-semibold text-ink-2">{label}</p>
      <p className={cn("num mt-1 text-[28px] font-light leading-none", VALUE_TONE[tone])}>{value}</p>
      {sub && <p className="mt-1.5 text-xs text-ink-3">{sub}</p>}
      {foot && <div className="mt-2.5">{foot}</div>}
    </>
  );
  const cls = "block rounded-2xl border border-line bg-card p-4 shadow-card";
  return href ? (
    <Link href={href} className={cn(cls, "transition-colors hover:border-line-strong hover:bg-shell/50")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Actual against target, as a thin bar with the figures beside it. */
export function TargetBar({ actual, target, label }: { actual: number; target: number | null; label?: string }) {
  if (!target) return null;
  const ratio = actual / target;
  const tone = ratio >= 0.95 ? "bg-good" : ratio >= 0.75 ? "bg-series-4" : "bg-crimson";
  return (
    <div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-neutral-bg"
        role="img"
        aria-label={`${Math.round(ratio * 100)}% of target`}
      >
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <p className="num mt-1 text-[11.5px] text-ink-3">
        {Math.round(ratio * 100)}% of {label ?? target.toLocaleString("en-IN")}
      </p>
    </div>
  );
}
