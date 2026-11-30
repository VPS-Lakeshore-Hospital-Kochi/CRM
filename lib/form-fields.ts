/** Field lists for the forms that appear on more than one screen. Plain data, usable anywhere. */
import type { FieldDef } from "@/components/ui/form-dialog";
import { dateInputValue, dateTimeInputValue } from "@/lib/dates";
import {
  ACCOUNT_STATUS_LABEL,
  ACCOUNT_TYPE_LABEL,
  ACTIVITY_TYPE_LABEL,
  AGREEMENT_TYPE_LABEL,
  CAMPAIGN_STATUS_LABEL,
  CONTACT_TYPE_LABEL,
  EVENT_STATUS_LABEL,
  EVENT_TYPE_LABEL,
  LOST_REASON_LABEL,
  OPP_TYPE_LABEL,
  SOURCE_LABEL,
  VERTICAL_LABEL,
  options,
} from "@/lib/labels";

type Option = { value: string; label: string };

export function enquiryFields(o: { owners: Option[]; specialties: Option[]; campaigns: Option[]; doctors: Option[]; accounts: Option[] }, editing = false): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true },
    { name: "mobile", label: "Mobile", type: "tel", hint: "Include the country code for numbers outside India." },
    { name: "city", label: "Place" },
    { name: "country", label: "Country" },
    { name: "vertical", label: "Vertical", type: "select", required: true, options: options(VERTICAL_LABEL) },
    { name: "source", label: "Source", type: "select", required: true, options: options(SOURCE_LABEL) },
    { name: "specialtyId", label: "Speciality", type: "select", options: o.specialties },
    { name: "interest", label: "Asked about", placeholder: "Package, procedure or doctor" },
    { name: "campaignId", label: "Campaign", type: "select", options: o.campaigns },
    { name: "referrerId", label: "Referring doctor", type: "select", options: o.doctors },
    { name: "accountId", label: "Account", type: "select", options: o.accounts, hint: "The corporate, insurer, clinic or facilitator this came through." },
    { name: "ownerId", label: "Owner", type: "select", options: o.owners },
    ...(editing
      ? ([
          { name: "appointmentAt", label: "Appointment", type: "datetime" },
          { name: "appointmentDoctor", label: "Appointment with" },
          { name: "revenue", label: "Billed amount", type: "money", hint: "What was billed for this visit or admission." },
          { name: "email", label: "Email", type: "email" },
        ] satisfies FieldDef[])
      : []),
    { name: "notes", label: "Notes", type: "textarea" },
  ];
}

export const LOST_FIELDS: FieldDef[] = [
  { name: "lostReason", label: "Reason", type: "select", required: true, options: options(LOST_REASON_LABEL), wide: true },
  { name: "notes", label: "What happened", type: "textarea" },
];

export const APPOINTMENT_FIELDS: FieldDef[] = [
  { name: "appointmentAt", label: "Date and time", type: "datetime", required: true },
  { name: "appointmentDoctor", label: "With", placeholder: "Consultant or clinic" },
];

/** Logging something that happened: a call, a message, a meeting, a note. */
export function interactionFields(withConnected: boolean): FieldDef[] {
  return [
    {
      name: "type",
      label: "Type",
      type: "select",
      required: true,
      options: options(ACTIVITY_TYPE_LABEL).filter((o) => ["CALL", "WHATSAPP", "EMAIL", "MEETING", "NOTE"].includes(o.value)),
    },
    { name: "subject", label: "Subject", required: true },
    { name: "notes", label: "What was said", type: "textarea" },
    ...(withConnected ? ([{ name: "connected", label: "I spoke to the person (moves a new enquiry to Connected)", type: "checkbox", wide: true }] satisfies FieldDef[]) : []),
  ];
}

export function taskFields(owners: Option[]): FieldDef[] {
  return [
    { name: "subject", label: "What needs doing", required: true, wide: true },
    { name: "dueAt", label: "Due", type: "datetime", required: true },
    { name: "ownerId", label: "Owner", type: "select", required: true, options: owners },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
}

/**
 * The field visit: the daily report's row. Pass the pickers when the visit is logged away from
 * a record's own page; on a doctor's or an account's page the record is already known.
 */
export function visitFields(pickers: { people: Option[]; accounts: Option[] } | null): FieldDef[] {
  return [
    ...(pickers
      ? ([
          { name: "contactId", label: "Person met", type: "select", options: pickers.people, hint: "A doctor or a key person." },
          { name: "accountId", label: "Organisation visited", type: "select", options: pickers.accounts, hint: "Clinic, insurer, corporate… Leave empty to use the person's own." },
        ] satisfies FieldDef[])
      : []),
    { name: "when", label: "When", type: "datetime", required: true },
    { name: "placeWorked", label: "Place worked" },
    { name: "notes", label: "Remarks", type: "textarea", placeholder: "What was discussed, and what they asked for" },
    { name: "followUp", label: "Next step", placeholder: "Leave empty if none", wide: true },
    { name: "followUpAt", label: "Next step due", type: "date" },
  ];
}

/**
 * A referral handed over in the field or on a call. The partner (doctor or organisation) comes
 * from the page it is added on, or from the pickers.
 */
export function referralFields(o: { specialties: Option[]; doctors?: Option[]; accounts?: Option[] }): FieldDef[] {
  return [
    ...(o.doctors ? ([{ name: "referrerId", label: "Referring doctor", type: "select", options: o.doctors }] satisfies FieldDef[]) : []),
    ...(o.accounts ? ([{ name: "accountId", label: "Or referring organisation", type: "select", options: o.accounts }] satisfies FieldDef[]) : []),
    { name: "name", label: "Patient's name", required: true },
    { name: "mobile", label: "Patient's mobile", type: "tel", required: true },
    { name: "specialtyId", label: "Speciality", type: "select", options: o.specialties },
    { name: "city", label: "Place" },
    { name: "interest", label: "Referred for", placeholder: "In a few words", wide: true },
    { name: "urgent", label: "Urgent — needs to be seen quickly", type: "checkbox", wide: true },
    { name: "notes", label: "Notes for the hospital team", type: "textarea" },
  ];
}

export const FEEDBACK_FIELDS: FieldDef[] = [
  {
    name: "referrerNote",
    label: "What the referrer was told",
    type: "textarea",
    required: true,
    placeholder: "Seen by the cardiology team on 12 Nov; admitted for angioplasty; discharged in good condition. Review with you in two weeks.",
    hint: "The referring doctor sees this in the referrer portal. No billing details or internal remarks.",
  },
];

/**
 * The values a form starts with, taken from a record: only the fields the form shows, with dates
 * turned into what the date inputs expect. Nothing else about the record is sent to the browser.
 */
export function formValues(fields: FieldDef[], record: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const field of fields) {
    const value = record[field.name];
    if (value instanceof Date) out[field.name] = field.type === "datetime" ? dateTimeInputValue(value) : dateInputValue(value);
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") out[field.name] = value;
    else out[field.name] = null;
  }
  return out;
}

export const PATIENT_FIELDS: FieldDef[] = [
  { name: "name", label: "Name", required: true },
  { name: "mobile", label: "Mobile", type: "tel" },
  { name: "mrn", label: "Hospital number (MRN)", hint: "From the HIS, once the person has registered." },
  { name: "email", label: "Email", type: "email" },
  { name: "gender", label: "Gender", type: "select", options: ["Female", "Male", "Other"].map((v) => ({ value: v, label: v })) },
  { name: "yearOfBirth", label: "Year of birth", type: "number" },
  { name: "city", label: "Place" },
  { name: "country", label: "Country" },
  { name: "preferredChannel", label: "Prefers to be contacted by", type: "select", options: ["WhatsApp", "Phone", "SMS", "Email"].map((v) => ({ value: v, label: v })) },
  { name: "consentMarketing", label: "Has agreed to receive health information and offers", type: "checkbox", wide: true },
  { name: "doNotContact", label: "Do not contact — the person has asked not to be approached", type: "checkbox", wide: true },
  { name: "notes", label: "Notes", type: "textarea", hint: "Non-clinical only: preferences, who to speak to, best time to call." },
];

export function doctorFields(o: { owners: Option[]; specialties: Option[]; territories: Option[]; accounts: Option[] }): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true, placeholder: "Dr. …" },
    { name: "qualification", label: "Qualification", placeholder: "MBBS, MD" },
    { name: "specialtyId", label: "Speciality", type: "select", options: o.specialties },
    { name: "registrationNo", label: "Council registration no." },
    { name: "accountId", label: "Clinic or hospital", type: "select", options: o.accounts },
    { name: "territoryId", label: "Territory", type: "select", options: o.territories },
    { name: "city", label: "Town" },
    { name: "mobile", label: "Mobile", type: "tel" },
    { name: "email", label: "Email", type: "email" },
    { name: "ownerId", label: "Relationship owner", type: "select", options: o.owners },
    { name: "notes", label: "Notes", type: "textarea", placeholder: "Best time to visit, interests, what they have asked for" },
  ];
}

export function keyPersonFields(owners: Option[]): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true },
    { name: "designation", label: "Designation" },
    { name: "type", label: "Role", type: "select", required: true, options: options(CONTACT_TYPE_LABEL).filter((o) => o.value !== "DOCTOR") },
    { name: "mobile", label: "Mobile", type: "tel" },
    { name: "email", label: "Email", type: "email" },
    { name: "ownerId", label: "Relationship owner", type: "select", options: owners },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
}

export function accountFields(o: { owners: Option[]; territories: Option[] }): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true, wide: true },
    { name: "type", label: "Type", type: "select", required: true, options: options(ACCOUNT_TYPE_LABEL) },
    { name: "vertical", label: "Vertical", type: "select", required: true, options: options(VERTICAL_LABEL) },
    { name: "status", label: "Status", type: "select", required: true, options: options(ACCOUNT_STATUS_LABEL) },
    { name: "ownerId", label: "Owner", type: "select", options: o.owners },
    { name: "territoryId", label: "Territory", type: "select", options: o.territories },
    { name: "city", label: "Town or city" },
    { name: "country", label: "Country" },
    { name: "phone", label: "Phone", type: "tel" },
    { name: "email", label: "Email", type: "email" },
    { name: "employeeCount", label: "Employees", type: "number", hint: "For corporates: sizes the health-check opportunity." },
    { name: "address", label: "Address", type: "textarea" },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
}

export function opportunityFields(o: { owners: Option[]; accounts: Option[] | null }): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true, wide: true, placeholder: "Who and what, e.g. Acme – annual health checks" },
    ...(o.accounts ? ([{ name: "accountId", label: "Account", type: "select", required: true, options: o.accounts }] satisfies FieldDef[]) : []),
    { name: "type", label: "Type", type: "select", required: true, options: options(OPP_TYPE_LABEL) },
    { name: "expectedValue", label: "Expected annual value", type: "money" },
    { name: "expectedClose", label: "Expected to close", type: "date" },
    { name: "ownerId", label: "Owner", type: "select", options: o.owners },
    { name: "notes", label: "Notes", type: "textarea", placeholder: "Requirements, decision makers, competition" },
  ];
}

export function agreementFields(o: { owners: Option[]; accounts: Option[] | null }, editing = false): FieldDef[] {
  return [
    { name: "title", label: "Title", required: true, wide: true },
    ...(o.accounts ? ([{ name: "accountId", label: "Account", type: "select", required: true, options: o.accounts }] satisfies FieldDef[]) : []),
    { name: "type", label: "Type", type: "select", required: true, options: options(AGREEMENT_TYPE_LABEL) },
    { name: "startDate", label: "Starts", type: "date", required: true },
    { name: "endDate", label: "Ends", type: "date", required: true },
    { name: "ownerId", label: "Owner", type: "select", options: o.owners },
    { name: "documentRef", label: "Document reference", hint: "File number, or the e-signature envelope." },
    ...(editing
      ? ([{ name: "status", label: "Status", type: "select", required: true, options: [{ value: "DRAFT", label: "Draft" }, { value: "ACTIVE", label: "In force" }, { value: "TERMINATED", label: "Terminated" }] }] satisfies FieldDef[])
      : []),
    { name: "terms", label: "Terms", type: "textarea", placeholder: "Discounts, credit period, package rates — in words" },
  ];
}

export function campaignFields(o: { owners: Option[]; specialties: Option[]; streams: string[]; budgetHeads: string[] }): FieldDef[] {
  const list = (values: string[]) => values.map((v) => ({ value: v, label: v }));
  return [
    { name: "name", label: "Activity", required: true, wide: true },
    { name: "stream", label: "Stream", type: "select", required: true, options: list(o.streams) },
    { name: "budgetHead", label: "Budget head", type: "select", required: true, options: list(o.budgetHeads) },
    { name: "specialtyId", label: "Department", type: "select", options: o.specialties, hint: "Leave empty for hospital-wide activity." },
    { name: "channel", label: "Channels", placeholder: "Search, social, outdoor…" },
    { name: "status", label: "Status", type: "select", required: true, options: options(CAMPAIGN_STATUS_LABEL) },
    { name: "ownerId", label: "Owner", type: "select", options: o.owners },
    { name: "goLiveDate", label: "Go-live", type: "date", required: true },
    { name: "endDate", label: "Ends", type: "date" },
    { name: "prepStartDate", label: "Preparation starts", type: "date" },
    { name: "kpiTarget", label: "KPI / target", placeholder: "What success looks like" },
    { name: "targetEnquiries", label: "Target enquiries", type: "number" },
    { name: "targetWalkIns", label: "Target walk-ins", type: "number" },
    { name: "budget", label: "Budget", type: "money", required: true },
    { name: "actualSpend", label: "Actual spend", type: "money", required: true },
    { name: "executionDetail", label: "Execution detail", type: "textarea" },
    { name: "resultNote", label: "Result against KPI", type: "textarea", placeholder: "Filled in once the activity has run" },
  ];
}

export function eventFields(o: { owners: Option[]; specialties: Option[]; territories: Option[]; accounts: Option[]; campaigns: Option[] }): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true, wide: true },
    { name: "type", label: "Type", type: "select", required: true, options: options(EVENT_TYPE_LABEL) },
    { name: "status", label: "Status", type: "select", required: true, options: options(EVENT_STATUS_LABEL) },
    { name: "date", label: "Date and time", type: "datetime", required: true },
    { name: "ownerId", label: "Owner", type: "select", options: o.owners },
    { name: "venue", label: "Venue" },
    { name: "city", label: "Town or city" },
    { name: "territoryId", label: "Territory", type: "select", options: o.territories },
    { name: "specialtyId", label: "Speciality", type: "select", options: o.specialties },
    { name: "accountId", label: "Host", type: "select", options: o.accounts, hint: "The corporate, association or clinic hosting it." },
    { name: "campaignId", label: "Campaign", type: "select", options: o.campaigns },
    { name: "expectedAttendees", label: "Expected attendance", type: "number" },
    { name: "budget", label: "Budget", type: "money" },
    { name: "attendeeCount", label: "Attended", type: "number", showWhen: { field: "status", in: ["COMPLETED"] } },
    { name: "screenedCount", label: "Screened", type: "number", showWhen: { field: "status", in: ["COMPLETED"] } },
    { name: "actualSpend", label: "Actual spend", type: "money", showWhen: { field: "status", in: ["COMPLETED"] } },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
}
