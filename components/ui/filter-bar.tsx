"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/components/ui/cn";

export type FilterDef = { name: string; label: string; options: { value: string; label: string }[] };

/**
 * One row of filters above a list. The selection lives in the URL, so a filtered view can be
 * bookmarked or shared and the server does the filtering.
 */
export function FilterBar({
  filters = [],
  searchPlaceholder,
  date,
  children,
}: {
  filters?: FilterDef[];
  searchPlaceholder?: string;
  /** A single-day picker, stored in the URL under `name`. */
  date?: { name: string; label: string; fallback: string };
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete("page");
    const query = next.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  };

  const active = filters.filter((f) => params.get(f.name)).length + (params.get("q") ? 1 : 0);

  return (
    <div className={cn("no-print flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5", pending && "opacity-70")}>
      {searchPlaceholder && (
        <form
          role="search"
          className="relative w-full sm:w-64"
          onSubmit={(event) => {
            event.preventDefault();
            set("q", String(new FormData(event.currentTarget).get("q") ?? "").trim());
          }}
        >
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input
            key={params.get("q") ?? ""}
            name="q"
            type="search"
            defaultValue={params.get("q") ?? ""}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 w-full rounded-full border border-line-strong bg-card pl-9 pr-3 text-[13.5px] placeholder:text-ink-3/80 focus:border-blue"
          />
        </form>
      )}
      {date && (
        <label className="flex h-9 items-center gap-2 rounded-full border border-line-strong bg-card pl-3 pr-2 text-[13.5px] text-ink-2">
          {date.label}
          <input
            type="date"
            value={params.get(date.name) ?? date.fallback}
            onChange={(event) => set(date.name, event.target.value)}
            className="bg-transparent text-ink focus:outline-none"
          />
        </label>
      )}
      {filters.map((filter) => {
        const value = params.get(filter.name) ?? "";
        return (
          <select
            key={filter.name}
            aria-label={filter.label}
            value={value}
            onChange={(event) => set(filter.name, event.target.value)}
            className={cn(
              "h-9 max-w-[11.5rem] rounded-full border bg-card pl-3 pr-7 text-[13.5px]",
              value ? "border-navy font-semibold text-navy" : "border-line-strong text-ink-2",
            )}
          >
            <option value="">{filter.label}</option>
            {filter.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      })}
      {active > 0 && (
        <button
          type="button"
          onClick={() => {
            // Clears the filters only: the tab, view or month the page is on stays put.
            const next = new URLSearchParams(params.toString());
            for (const name of ["q", "page", date?.name, ...filters.map((f) => f.name)]) if (name) next.delete(name);
            const query = next.toString();
            startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
          }}
          className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[13px] text-ink-2 hover:bg-shell"
        >
          <X size={14} aria-hidden /> Clear
        </button>
      )}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}
