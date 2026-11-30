"use client";

import { portalSignIn } from "@/actions/portal";
import { Button } from "@/components/ui/button";
import { useFormAction } from "@/components/ui/use-form-action";

const input =
  "mt-1 block h-12 w-full rounded-xl border border-line-strong bg-card px-3.5 text-base text-ink focus:border-blue focus:outline-2 focus:outline-offset-0 focus:outline-blue/30";

export function PortalSignInForm() {
  const { state, pending, onSubmit } = useFormAction(portalSignIn);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="mobile" className="text-xs font-semibold text-ink-2">
          Mobile number
        </label>
        <input id="mobile" name="mobile" type="tel" inputMode="tel" autoComplete="tel" required autoFocus className={input} />
      </div>
      <div>
        <label htmlFor="code" className="text-xs font-semibold text-ink-2">
          Access code
        </label>
        <input id="code" name="code" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} required placeholder="XXXXX-XXXXX" className={`${input} num tracking-widest`} />
      </div>
      {state?.error && (
        <p className="rounded-xl bg-crit-bg px-3.5 py-2.5 text-[13px] font-semibold text-crit" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={pending} className="h-12 w-full text-base">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
