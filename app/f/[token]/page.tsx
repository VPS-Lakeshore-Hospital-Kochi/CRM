import type { Metadata } from "next";
import Image from "next/image";
import { db } from "@/lib/db";
import { FeedbackForm } from "./form";

export const metadata: Metadata = { title: "Your feedback", robots: { index: false, follow: false } };

/** The public feedback page. The token in the address is all it knows about the visitor. */
export default async function FeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const feedback = await db().feedback.findUnique({ where: { token }, select: { submittedAt: true, touchpoint: true } });

  return (
    <div className="min-h-dvh bg-bg">
      <div className="mx-auto w-full max-w-xl px-4 py-8">
        <Image src="/brand/logo.png" alt="VPS Lakeshore" width={466} height={142} priority className="h-11 w-auto" />
        <p className="kicker mt-7 text-crimson">Your feedback</p>
        <h1 className="mb-5 mt-1.5 text-[26px] font-light leading-tight text-navy">Tell us how we did</h1>
        {!feedback ? (
          <div className="rounded-2xl border border-line bg-card p-6 shadow-card">
            <p className="text-sm font-semibold text-ink">This link is not valid.</p>
            <p className="mt-1 text-sm text-ink-2">Please check the message you received, or ask the hospital for a new link.</p>
          </div>
        ) : feedback.submittedAt ? (
          <div className="rounded-2xl border border-line bg-card p-6 shadow-card">
            <p className="text-sm font-semibold text-ink">Thank you — we already have your answer.</p>
            <p className="mt-1 text-sm text-ink-2">Each link can be used once.</p>
          </div>
        ) : (
          <FeedbackForm token={token} />
        )}
        <p className="mt-6 text-center text-xs text-ink-3">VPS Lakeshore Hospital, Kochi. Your answer is used only to improve our care and service.</p>
      </div>
    </div>
  );
}
