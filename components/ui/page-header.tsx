import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

/** Kicker, light display heading, optional sub-line; actions sit to the right and wrap below on phones. */
export function PageHeader({
  kicker,
  title,
  sub,
  back,
  children,
}: {
  kicker?: string;
  title: ReactNode;
  sub?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="kicker inline-flex items-center gap-0.5 hover:text-navy">
            <ChevronLeft size={13} aria-hidden /> {back.label}
          </Link>
        ) : (
          kicker && <p className="kicker text-crimson">{kicker}</p>
        )}
        <h1 className="mt-1 text-[26px] font-light leading-tight text-navy">{title}</h1>
        {sub && <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">{sub}</div>}
      </div>
      {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
