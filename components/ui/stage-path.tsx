"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { ActionState } from "@/lib/action-state";

/**
 * The record's stages as a row of steps (Salesforce's "Path"). Clicking a step moves the record
 * there. A closed-lost record shows every step as not reached.
 */
export function StagePath({
  stages,
  current,
  closed,
  disabled,
  onSelect,
}: {
  stages: { value: string; label: string }[];
  current: string;
  /** The record ended somewhere off the path (lost). */
  closed?: boolean;
  disabled?: boolean;
  onSelect: (stage: string) => Promise<ActionState>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const reached = closed ? -1 : stages.findIndex((s) => s.value === current);

  return (
    <div>
      <ol className={cn("scroll-x flex gap-1", pending && "opacity-60")}>
        {stages.map((stage, index) => {
          const done = index < reached;
          const active = index === reached;
          return (
            <li key={stage.value} className="min-w-[104px] flex-1">
              <button
                type="button"
                disabled={disabled || pending || active}
                aria-current={active ? "step" : undefined}
                onClick={() =>
                  startTransition(async () => {
                    const result = await onSelect(stage.value);
                    setError(result?.ok ? null : (result?.error ?? "Could not change the stage."));
                  })
                }
                className={cn(
                  "flex h-10 w-full items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors",
                  active && "border-navy bg-navy text-white",
                  done && "border-transparent bg-blue-tint text-blue-ink hover:bg-[#d7e8f5]",
                  !active && !done && "border-line-strong bg-card text-ink-2 hover:border-navy hover:text-navy",
                  disabled && "cursor-default",
                )}
              >
                {done && <Check size={14} aria-hidden />}
                {stage.label}
              </button>
            </li>
          );
        })}
      </ol>
      {error && (
        <p className="mt-2 text-xs font-semibold text-crit" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
