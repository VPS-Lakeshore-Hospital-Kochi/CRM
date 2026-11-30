/**
 * The CRM's business rules, as pure functions: no database, no framework. The same code runs in
 * pages, server actions and the tests.
 */
import { DAY_MS } from "@/lib/dates";

/* ───────── Referral doctor classification ───────── */

export type DoctorClass = "A_PLUS" | "A" | "B" | "C" | "UNCLASSIFIED";

/** Lower bounds, in patients referred per month. */
export type ClassThresholds = { aPlus: number; a: number; b: number; c: number };

export const DEFAULT_CLASS_THRESHOLDS: ClassThresholds = { aPlus: 20, a: 10, b: 5, c: 1 };

/** A doctor's class from their average referrals per month over the classification window. */
export function classifyDoctor(avgPerMonth: number, t: ClassThresholds = DEFAULT_CLASS_THRESHOLDS): DoctorClass {
  if (avgPerMonth >= t.aPlus) return "A_PLUS";
  if (avgPerMonth >= t.a) return "A";
  if (avgPerMonth >= t.b) return "B";
  if (avgPerMonth >= t.c) return "C";
  return "UNCLASSIFIED";
}

export const CLASS_ORDER: DoctorClass[] = ["A_PLUS", "A", "B", "C", "UNCLASSIFIED"];

/* ───────── Agreements ───────── */

export type AgreementState = "DRAFT" | "ACTIVE" | "EXPIRING" | "EXPIRED" | "RENEWED" | "TERMINATED";

/**
 * Where an agreement stands today. Only DRAFT, ACTIVE and TERMINATED are stored; the rest follow
 * from the end date, so nobody has to remember to mark an agreement expired.
 */
export function agreementState(
  a: { status: "DRAFT" | "ACTIVE" | "TERMINATED"; endDate: Date; renewedById?: string | null },
  now: Date,
  alertDays: number,
): AgreementState {
  if (a.status === "TERMINATED") return "TERMINATED";
  if (a.status === "DRAFT") return "DRAFT";
  if (a.renewedById) return "RENEWED";
  if (a.endDate.getTime() < now.getTime()) return "EXPIRED";
  if (a.endDate.getTime() - now.getTime() <= alertDays * DAY_MS) return "EXPIRING";
  return "ACTIVE";
}

/* ───────── Enquiry funnel ───────── */

export type EnquiryStage = "NEW" | "CONNECTED" | "APPOINTMENT" | "WALKED_IN" | "ADMITTED" | "LOST";

/** The forward path. LOST can happen from any of them. */
export const STAGE_PATH: EnquiryStage[] = ["NEW", "CONNECTED", "APPOINTMENT", "WALKED_IN", "ADMITTED"];

export type StageTimestamps = {
  connectedAt: Date | null;
  walkedInAt: Date | null;
  admittedAt: Date | null;
  closedAt: Date | null;
};

/**
 * The timestamps an enquiry should carry after moving to `stage`.
 *
 * Moving forward fills every milestone passed on the way (someone marked "Walked in" without
 * first marking "Connected" was, in fact, connected), so the funnel never shows more walk-ins
 * than connections. Moving back clears the milestones no longer reached. LOST keeps what was
 * reached and closes the enquiry.
 */
export function timestampsForStage(stage: EnquiryStage, current: StageTimestamps, now: Date): StageTimestamps {
  // Only the four timestamps are returned, whatever else `current` carries: callers pass whole
  // records and spread the result into an update.
  if (stage === "LOST") {
    return { connectedAt: current.connectedAt, walkedInAt: current.walkedInAt, admittedAt: current.admittedAt, closedAt: current.closedAt ?? now };
  }
  const reached = STAGE_PATH.indexOf(stage);
  const keep = (at: Date | null, index: number) => (reached >= index ? (at ?? now) : null);
  const admittedAt = keep(current.admittedAt, 4);
  return {
    connectedAt: keep(current.connectedAt, 1),
    walkedInAt: keep(current.walkedInAt, 3),
    admittedAt,
    closedAt: admittedAt ? (current.closedAt ?? now) : null,
  };
}

export type FunnelCounts = { enquiries: number; connected: number; walkedIn: number; admitted: number };

export type FunnelRates = {
  connectedRate: number | null;
  walkInRate: number | null;
  admissionRate: number | null;
};

/** Each rate is a share of all enquiries — the definition the marketing scorecard uses. */
export function funnelRates(c: FunnelCounts): FunnelRates {
  const share = (n: number) => (c.enquiries > 0 ? n / c.enquiries : null);
  return { connectedRate: share(c.connected), walkInRate: share(c.walkedIn), admissionRate: share(c.admitted) };
}

/** Spend divided by a count, in whole rupees; null when there is nothing to divide by. */
export function costPer(spend: number, count: number): number | null {
  return count > 0 ? Math.round(spend / count) : null;
}

/* ───────── First-response clock ───────── */

export type ResponseState = "ANSWERED" | "WITHIN" | "BREACHED";

/** Whether a new enquiry is still inside its first-response target. */
export function responseState(
  e: { stage: EnquiryStage; createdAt: Date; connectedAt: Date | null },
  now: Date,
  targetHours: number,
): ResponseState {
  if (e.stage !== "NEW" || e.connectedAt) return "ANSWERED";
  return now.getTime() - e.createdAt.getTime() > targetHours * 3600_000 ? "BREACHED" : "WITHIN";
}

/* ───────── Achievement against target ───────── */

export function achievement(actual: number, target: number | null | undefined): number | null {
  return target && target > 0 ? actual / target : null;
}

/** Colour band for an achievement ratio. */
export function achievementTone(ratio: number | null): "good" | "warn" | "crit" | "neutral" {
  if (ratio == null) return "neutral";
  if (ratio >= 0.95) return "good";
  if (ratio >= 0.75) return "warn";
  return "crit";
}

/* ───────── Net Promoter Score ───────── */

export type Nps = { responses: number; promoters: number; passives: number; detractors: number; score: number | null };

/** A score of 9 or 10 is a promoter, 7 or 8 passive, 6 or below a detractor. */
export function npsBand(score: number): "PROMOTER" | "PASSIVE" | "DETRACTOR" {
  return score >= 9 ? "PROMOTER" : score >= 7 ? "PASSIVE" : "DETRACTOR";
}

/** NPS: the share of promoters minus the share of detractors, from −100 to 100. */
export function npsOf(scores: number[]): Nps {
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  const responses = scores.length;
  return {
    responses,
    promoters,
    passives: responses - promoters - detractors,
    detractors,
    score: responses ? Math.round(((promoters - detractors) / responses) * 100) : null,
  };
}

/* ───────── References and phone numbers ───────── */

/** ENQ-2611-00042: year and month of creation, then a running number. */
export function enquiryRef(year: number, month0: number, sequence: number): string {
  const yymm = `${String(year % 100).padStart(2, "0")}${String(month0 + 1).padStart(2, "0")}`;
  return `ENQ-${yymm}-${String(sequence).padStart(5, "0")}`;
}

/**
 * A mobile number reduced to what identifies it: digits only, with India's country code and any
 * leading zero dropped, so "+91 98470 12345", "098470-12345" and "9847012345" all match.
 * Numbers that keep a non-Indian country code are returned with a leading "+".
 */
export function normaliseMobile(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  const international = trimmed.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (international && !(digits.startsWith("91") && digits.length === 12)) return `+${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}
