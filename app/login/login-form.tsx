"use client";

import { signIn } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { useFormAction } from "@/components/ui/use-form-action";

const input =
  "mt-1 block h-11 w-full rounded-xl border border-line-strong bg-card px-3.5 text-sm text-ink focus:border-blue focus:outline-2 focus:outline-offset-0 focus:outline-blue/30";

export function LoginForm() {
  const { state, pending, onSubmit } = useFormAction(signIn);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="email" className="text-xs font-semibold text-ink-2">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required autoFocus className={input} />
      </div>
      <div>
        <label htmlFor="password" className="text-xs font-semibold text-ink-2">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={input} />
      </div>
      {state?.error && (
        <p className="rounded-xl bg-crit-bg px-3.5 py-2.5 text-[13px] font-semibold text-crit" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={pending} className="h-11 w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
