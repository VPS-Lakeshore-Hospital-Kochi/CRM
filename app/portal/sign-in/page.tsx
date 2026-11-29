import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getPortalDoctor } from "@/lib/auth/portal-session";
import { PortalSignInForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default async function PortalSignInPage() {
  if (await getPortalDoctor()) redirect("/portal");
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Image src="/brand/logo.png" alt="VPS Lakeshore" width={466} height={142} priority className="h-12 w-auto self-start" />
      <p className="kicker mt-8 text-crimson">Referrer portal</p>
      <h1 className="mt-1.5 text-[28px] font-light leading-tight text-navy">Refer a patient, and follow their care</h1>
      <p className="mb-7 mt-2 text-sm text-ink-2">Sign in with the mobile number we have for you and the access code your Lakeshore contact gave you.</p>
      <PortalSignInForm />
      <p className="mt-8 text-xs text-ink-3">For emergencies, call the hospital directly. Do not use this page for a patient who needs immediate transfer.</p>
    </div>
  );
}
