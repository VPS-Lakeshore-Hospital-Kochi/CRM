import { audit } from "@/lib/audit";
import { can } from "@/lib/auth/rbac";
import { getCurrentUser } from "@/lib/auth/session";
import { getDoctorStats } from "@/lib/data/doctors";
import { enquiryWhere } from "@/lib/data/enquiries";
import { describeFilters, outreachWhere, pickFilters } from "@/lib/data/outreach";
import { DAY_MS, dateInputValue, fmtDate, fmtDateTime, parseDateInput, parseMonthKey, startOfDay, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { IMPORT_COLUMNS } from "@/lib/import-plan";
import {
  ACCOUNT_STATUS_LABEL,
  ACCOUNT_TYPE_LABEL,
  AGREEMENT_STATE_LABEL,
  AGREEMENT_TYPE_LABEL,
  CAMPAIGN_STATUS_LABEL,
  CLASS_LABEL,
  LOST_REASON_LABEL,
  SOURCE_LABEL,
  STAGE_LABEL,
  VERTICAL_LABEL,
} from "@/lib/labels";
import { agreementState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

type Cell = string | number | null | undefined;

/**
 * One CSV cell. Quoted when needed, and a leading = + - @ is defused with an apostrophe so a
 * value typed by a patient or a doctor cannot run as a formula when the file is opened.
 */
function cell(value: Cell): string {
  if (value == null) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csv(name: string, header: string[], rows: Cell[][]): Response {
  const body = [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
  // The byte-order mark makes Excel read the file as UTF-8, so ₹ and names survive.
  return new Response(`﻿${body}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${dateInputValue(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

const MAX_ROWS = 20_000;

export async function GET(request: Request, { params }: { params: Promise<{ entity: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const { entity } = await params;
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const now = new Date();

  switch (entity) {
    case "enquiries": {
      const rows = await db().enquiry.findMany({
        where: enquiryWhere(query, user.id, now),
        orderBy: { createdAt: "desc" },
        take: MAX_ROWS,
        include: { owner: { select: { name: true } }, specialty: { select: { name: true } }, campaign: { select: { name: true, code: true } }, referrer: { select: { name: true } }, account: { select: { name: true } } },
      });
      return csv(
        "enquiries",
        ["Reference", "Received", "Name", "Mobile", "Place", "Country", "Vertical", "Source", "Speciality", "Asked about", "Campaign", "Campaign code", "Referred by", "Account", "Stage", "Lost reason", "Owner", "Connected", "Appointment", "Walked in", "Admitted", "Billed (INR)", "Feedback sent"],
        rows.map((e) => [
          e.ref, fmtDateTime(e.createdAt), e.name, e.mobile, e.city, e.country, VERTICAL_LABEL[e.vertical], SOURCE_LABEL[e.source], e.specialty?.name, e.interest, e.campaign?.name, e.campaign?.code, e.referrer?.name, e.account?.name,
          STAGE_LABEL[e.stage], e.lostReason ? LOST_REASON_LABEL[e.lostReason] : "", e.owner?.name, e.connectedAt ? fmtDateTime(e.connectedAt) : "", e.appointmentAt ? fmtDateTime(e.appointmentAt) : "", e.walkedInAt ? fmtDateTime(e.walkedInAt) : "", e.admittedAt ? fmtDateTime(e.admittedAt) : "", e.revenue, e.feedbackSentAt ? fmtDate(e.feedbackSentAt) : "",
        ]),
      );
    }
    case "doctors": {
      const [rows, stats] = await Promise.all([
        db().contact.findMany({ where: { type: "DOCTOR", active: true }, orderBy: { name: "asc" }, include: { specialty: { select: { name: true } }, account: { select: { name: true } }, territory: { select: { name: true } }, owner: { select: { name: true } } } }),
        getDoctorStats(),
      ]);
      return csv(
        "referral-doctors",
        ["Doctor", "Qualification", "Speciality", "Practises at", "Town", "Territory", "Class", "Referred this month", "Average a month", "Last met", "Mobile", "Owner", "Portal access"],
        rows.map((d) => {
          const s = stats.get(d.id);
          return [d.name, d.qualification, d.specialty?.name, d.account?.name, d.city, d.territory?.name, s.klass === "UNCLASSIFIED" ? "" : CLASS_LABEL[s.klass], s.thisMonth, s.avgPerMonth.toFixed(1), d.lastVisitedAt ? fmtDate(d.lastVisitedAt) : "", d.mobile, d.owner?.name, d.portalEnabled ? "Yes" : "No"];
        }),
      );
    }
    case "accounts": {
      const rows = await db().account.findMany({ orderBy: { name: "asc" }, include: { owner: { select: { name: true } }, territory: { select: { name: true } }, _count: { select: { contacts: true, enquiries: true } } } });
      return csv(
        "accounts",
        ["Account", "Type", "Vertical", "Status", "Town", "Country", "Territory", "Owner", "Employees", "People", "Enquiries"],
        rows.map((a) => [a.name, ACCOUNT_TYPE_LABEL[a.type], VERTICAL_LABEL[a.vertical], ACCOUNT_STATUS_LABEL[a.status], a.city, a.country, a.territory?.name, a.owner?.name, a.employeeCount, a._count.contacts, a._count.enquiries]),
      );
    }
    case "agreements": {
      const [rows, settings] = await Promise.all([db().agreement.findMany({ orderBy: { endDate: "asc" }, include: { account: { select: { name: true } }, owner: { select: { name: true } } } }), getSettings()]);
      return csv(
        "agreements",
        ["Agreement", "Account", "Type", "Starts", "Ends", "Status", "Owner", "Document reference", "Terms"],
        rows.map((a) => [a.title, a.account.name, AGREEMENT_TYPE_LABEL[a.type], fmtDate(a.startDate), fmtDate(a.endDate), AGREEMENT_STATE_LABEL[agreementState(a, now, settings.agreementAlertDays)], a.owner?.name, a.documentRef, a.terms]),
      );
    }
    case "campaigns": {
      const month = parseMonthKey(query.month) ?? startOfMonth(now);
      const monthEnd = startOfMonth(month, 1);
      const rows = await db().campaign.findMany({
        where: { goLiveDate: { lt: monthEnd }, OR: [{ endDate: { gte: month } }, { endDate: null, goLiveDate: { gte: month } }] },
        orderBy: [{ stream: "asc" }, { goLiveDate: "asc" }],
        include: { owner: { select: { name: true } }, specialty: { select: { name: true } }, _count: { select: { enquiries: true } } },
      });
      return csv(
        "campaigns",
        ["Code", "Activity", "Stream", "Budget head", "Department", "Go-live", "Ends", "Status", "KPI / target", "Budget (INR)", "Actual (INR)", "Enquiries, all time", "Owner", "Result against KPI"],
        rows.map((c) => [c.code, c.name, c.stream, c.budgetHead, c.specialty?.name ?? "Hospital-wide", fmtDate(c.goLiveDate), c.endDate ? fmtDate(c.endDate) : "", CAMPAIGN_STATUS_LABEL[c.status], c.kpiTarget, c.budget, c.actualSpend, c._count.enquiries, c.owner?.name, c.resultNote]),
      );
    }
    case "visits": {
      const day = parseDateInput(query.date) ?? startOfDay(now);
      const [rows, stats] = await Promise.all([
        db().activity.findMany({
          where: { type: "VISIT", status: "DONE", completedAt: { gte: day, lt: new Date(day.getTime() + DAY_MS) }, ...(query.owner ? { ownerId: query.owner } : {}) },
          orderBy: { completedAt: "asc" },
          include: { owner: { select: { name: true } }, contact: { select: { id: true, name: true, type: true, mobile: true, city: true, designation: true, specialty: { select: { name: true } } } }, account: { select: { name: true, city: true } } },
        }),
        getDoctorStats(),
      ]);
      return csv(
        "daily-report",
        ["Date", "Employee", "Place worked", "Class", "Met", "Organisation", "Speciality / role", "Location", "Contact no.", "Remarks"],
        rows.map((v) => {
          const klass = v.contact?.type === "DOCTOR" ? stats.get(v.contact.id).klass : null;
          return [fmtDate(v.completedAt), v.owner.name, v.placeWorked, klass && klass !== "UNCLASSIFIED" ? CLASS_LABEL[klass] : "", v.contact?.name, v.account?.name, v.contact?.specialty?.name ?? v.contact?.designation, v.contact?.city ?? v.account?.city, v.contact?.mobile, v.notes];
        }),
      );
    }
    case "outreach": {
      // A contact list for a campaign. Restricted to the people who run campaigns, limited to
      // patients who have consented, and written to the audit log every time.
      if (!can(user.role, "campaigns.write")) return new Response("Your role cannot export outreach lists", { status: 403 });
      const filters = pickFilters(query);
      const rows = await db().patient.findMany({
        where: outreachWhere(filters, now).contactable,
        orderBy: { name: "asc" },
        take: MAX_ROWS,
        include: { enquiries: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, specialty: { select: { name: true } } } } },
      });
      await audit({ userId: user.id, action: "export", entity: "Segment", summary: `Exported an outreach list of ${rows.length} patients: ${describeFilters(filters)}` });
      return csv(
        "outreach-list",
        ["Name", "Mobile", "Email", "Prefers", "Place", "Country", "Last speciality", "Last enquiry", "Agreed to marketing on"],
        rows.map((p) => [p.name, p.mobile, p.email, p.preferredChannel, p.city, p.country, p.enquiries[0]?.specialty?.name, p.enquiries[0] ? fmtDate(p.enquiries[0].createdAt) : "", p.consentAt ? fmtDate(p.consentAt) : ""]),
      );
    }
    // Blank files with the right header row, for preparing an import.
    case "template-doctors":
      return csv("doctors-template", IMPORT_COLUMNS.doctors.map((c) => c.header), []);
    case "template-accounts":
      return csv("accounts-template", IMPORT_COLUMNS.accounts.map((c) => c.header), []);
    default:
      return new Response("Unknown export", { status: 404 });
  }
}
