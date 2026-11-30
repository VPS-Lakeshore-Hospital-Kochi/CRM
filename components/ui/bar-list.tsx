import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export type BarItem = { label: string; value: number; display?: string; note?: ReactNode; href?: string };

/**
 * A ranked list with a thin bar per row and the value written beside it. Used wherever the
 * question is "which is biggest": the value is always visible, so nothing depends on hover.
 */
export function BarList({ items, color = "bg-series-1", empty = "Nothing to show yet." }: { items: BarItem[]; color?: string; empty?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) return <p className="py-6 text-center text-[13px] text-ink-3">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            {item.href ? (
              <Link href={item.href} className="min-w-0 truncate text-ink hover:text-blue-ink hover:underline">
                {item.label}
              </Link>
            ) : (
              <span className="min-w-0 truncate text-ink">{item.label}</span>
            )}
            <span className="num shrink-0 font-semibold text-ink">
              {item.display ?? item.value.toLocaleString("en-IN")}
              {item.note && <span className="ml-1.5 font-normal text-ink-3">{item.note}</span>}
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-neutral-bg">
            <div className={cn("h-full rounded-full", color)} style={{ width: `${Math.max(1.5, (item.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The enquiry funnel: each step's count, and its share of all enquiries. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 0);
  return (
    <ol className="space-y-2">
      {steps.map((step, i) => (
        <li key={step.label} className="grid grid-cols-[92px_1fr_auto] items-center gap-3 text-[13px]">
          <span className="text-ink-2">{step.label}</span>
          <div className="h-6 rounded-md bg-neutral-bg">
            <div
              className="h-full rounded-md bg-series-1"
              style={{ width: `${Math.max(1, (step.value / top) * 100)}%`, opacity: 1 - i * 0.16 }}
            />
          </div>
          <span className="num w-24 text-right">
            <span className="font-semibold text-ink">{step.value.toLocaleString("en-IN")}</span>
            {i > 0 && <span className="ml-1.5 text-ink-3">{Math.round((step.value / top) * 100)}%</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
