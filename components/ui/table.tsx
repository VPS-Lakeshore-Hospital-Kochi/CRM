import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/** A data table that scrolls sideways inside its card on narrow screens. */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="scroll-x">
      <table className={cn("w-full border-collapse text-left text-[13.5px]", className)}>{children}</table>
    </div>
  );
}

export function Th({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap border-b border-line bg-shell/60 px-3 py-2.5 text-xs font-semibold text-ink-2 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5",
        right && "text-right",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) {
  return (
    <td
      className={cn(
        "border-b border-line px-3 py-2.5 align-middle first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5",
        right && "num text-right",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function Tr({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={cn("last:[&>td]:border-b-0 hover:bg-shell/40", className)}>{children}</tr>;
}

/** Every list needs one: says what is missing and, where it helps, what to do about it. */
export function EmptyState({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="px-5 py-10 text-center">
      <p className="text-sm font-semibold text-ink">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-3">{hint}</p>}
      {children && <div className="mt-4 flex justify-center">{children}</div>}
    </div>
  );
}
