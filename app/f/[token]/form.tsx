"use client";

import { useState } from "react";
import { submitFeedback } from "@/actions/feedback";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { useFormAction } from "@/components/ui/use-form-action";

/** Eleven large buttons, 0 to 10, then an optional comment. Built for a phone held in one hand. */
export function FeedbackForm({ token }: { token: string }) {
  const { state, pending, onSubmit } = useFormAction(submitFeedback);
  const [score, setScore] = useState<number | null>(null);

  if (state?.ok) {
    return (
      <div className="rounded-2xl border border-line bg-card p-6 text-center shadow-card">
        <p className="text-xl font-light text-navy">Thank you.</p>
        <p className="mt-2 text-sm text-ink-2">Your answer has reached the team at VPS Lakeshore. It helps us look after the next person better.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
      <input type="hidden" name="token" value={token} />
      <fieldset>
        <legend className="text-[15px] font-semibold text-ink">How likely are you to recommend VPS Lakeshore to family and friends?</legend>
        <div className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-11">
          {Array.from({ length: 11 }, (_, n) => (
            <label key={n} className={cn("flex h-11 cursor-pointer items-center justify-center rounded-xl border text-[15px] font-semibold transition-colors", score === n ? "border-navy bg-navy text-white" : "border-line-strong bg-card text-ink hover:border-navy")}>
              <input type="radio" name="score" value={n} required className="sr-only" checked={score === n} onChange={() => setScore(n)} />
              {n}
            </label>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-xs text-ink-3">
          <span>0 · Not at all likely</span>
          <span>10 · Extremely likely</span>
        </div>
      </fieldset>
      <div>
        <label htmlFor="comment" className="text-[15px] font-semibold text-ink">
          What is the main reason for your answer?
        </label>
        <p className="text-xs text-ink-3">Optional. Please do not include medical details.</p>
        <textarea id="comment" name="comment" rows={4} maxLength={2000} className="mt-2 block w-full rounded-xl border border-line-strong bg-card px-3 py-2 text-base text-ink focus:border-blue" />
      </div>
      <label className="flex items-start gap-2.5 text-sm text-ink">
        <input type="checkbox" name="mayContact" className="mt-0.5 size-4 accent-[var(--navy)]" />
        The hospital may call me about what I have written.
      </label>
      {state?.error && (
        <p className="rounded-xl bg-crit-bg px-3.5 py-2.5 text-[13px] font-semibold text-crit" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={pending} className="h-12 w-full text-base">
        {pending ? "Sending…" : "Send my answer"}
      </Button>
    </form>
  );
}
