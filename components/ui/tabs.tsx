import Link from "next/link";
import { cn } from "@/components/ui/cn";

/** Tabs that are links, so the selected tab lives in the URL and survives a reload. */
export function Tabs({ tabs, current }: { tabs: { key: string; label: string; href: string; count?: number }[]; current: string }) {
  return (
    <nav className="scroll-x no-print mb-4 border-b border-line" aria-label="Sections">
      <ul className="flex min-w-max gap-1">
        {tabs.map((tab) => {
          const active = tab.key === current;
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm",
                  active ? "border-navy font-semibold text-navy" : "border-transparent text-ink-2 hover:text-navy",
                )}
              >
                {tab.label}
                {tab.count != null && (
                  <span className={cn("num rounded-full px-1.5 text-[11px] leading-[18px]", active ? "bg-navy text-white" : "bg-neutral-bg text-ink-2")}>
                    {tab.count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
