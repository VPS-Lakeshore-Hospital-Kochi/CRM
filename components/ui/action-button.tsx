"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import type { ActionState } from "@/lib/action-state";

/** A button that runs a server action straight away, with an optional "are you sure?" step. */
export function ActionButton({
  action,
  children,
  variant = "outline",
  size = "sm",
  confirm,
  className,
  title,
}: {
  action: () => Promise<ActionState>;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Ask before running: the button turns into "Yes, …" / "No". */
  confirm?: string;
  className?: string;
  title?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () =>
    startTransition(async () => {
      const result = await action();
      setAsking(false);
      if (result?.ok) {
        setError(null);
        if (result.redirectTo) router.push(result.redirectTo);
        else router.refresh();
      } else {
        setError(result?.error ?? "That did not work.");
      }
    });

  if (asking) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="text-xs text-ink-2">{confirm}</span>
        <Button variant="danger" size="sm" disabled={pending} onClick={run}>
          {pending ? "Working…" : "Yes"}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => setAsking(false)}>
          No
        </Button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant={variant} size={size} className={className} title={title} disabled={pending} onClick={confirm ? () => setAsking(true) : run}>
        {pending ? "Working…" : children}
      </Button>
      {error && (
        <span className="text-xs font-semibold text-crit" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
