import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="hidden flex-col justify-between bg-navy p-12 text-white lg:flex">
        <Image src="/brand/logo-reversed.png" alt="VPS Lakeshore" width={690} height={215} priority className="h-12 w-auto self-start" />
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">Business development · Marketing</p>
          <h1 className="mt-3 max-w-md text-[40px] font-light leading-[1.08] tracking-tight">
            Every enquiry, referral and tie-up in one place.
          </h1>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/75">
            Follow a patient from first enquiry to admission, keep referring doctors close, and see which campaigns bring people in.
          </p>
        </div>
        <p className="text-xs text-white/50">VPS Lakeshore Hospital, Kochi</p>
      </div>
      <div className="flex items-center justify-center bg-card px-5 py-10">
        <div className="w-full max-w-sm">
          <Image src="/brand/logo.png" alt="VPS Lakeshore" width={466} height={142} priority className="mb-8 h-11 w-auto lg:hidden" />
          <p className="kicker text-crimson">Lakeshore CRM</p>
          <h2 className="mt-1.5 text-[28px] font-light leading-tight text-navy">Sign in</h2>
          <p className="mb-7 mt-1 text-sm text-ink-2">Use the account your administrator gave you.</p>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
