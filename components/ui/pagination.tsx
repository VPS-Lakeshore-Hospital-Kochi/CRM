import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

/** Previous / next links that keep every other query parameter. */
export function Pagination({
  page,
  pageSize,
  total,
  params,
  basePath,
}: {
  page: number;
  pageSize: number;
  total: number;
  params: Record<string, string | undefined>;
  basePath: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page") q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="no-print flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 sm:px-5">
      <p className="num text-xs text-ink-3">
        {from.toLocaleString("en-IN")}–{to.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={buttonClass("outline", "sm")}>
            Previous
          </Link>
        ) : (
          <span className={buttonClass("outline", "sm", "pointer-events-none opacity-40")}>Previous</span>
        )}
        {page < pages ? (
          <Link href={href(page + 1)} className={buttonClass("outline", "sm")}>
            Next
          </Link>
        ) : (
          <span className={buttonClass("outline", "sm", "pointer-events-none opacity-40")}>Next</span>
        )}
      </div>
    </div>
  );
}
