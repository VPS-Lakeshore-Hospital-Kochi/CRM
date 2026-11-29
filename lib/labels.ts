/** Display names and badge tones for every coded value. One place, so screens and exports agree. */
import type { Tone } from "@/components/ui/badge";

type Labels<K extends string> = Record<K, string>;

export const ROLE_LABEL: Labels<string> = {
  ADMIN: "Administrator",
  LEADERSHIP: "Leadership",
  BD_HEAD: "Head of BD",
  BD_MANAGER: "BD manager",
  BD_EXECUTIVE: "BD executive",
  MARKETING_MANAGER: "Marketing manager",
  MARKETING_EXECUTIVE: "Marketing executive",
  ENQUIRY_DESK: "Enquiry desk",
};

export const VERTICAL_LABEL: Labels<string> = {
  REFERRAL: "Referral",
  CORPORATE: "Corporate & insurance",
  INTERNATIONAL: "International",
  COMMUNITY: "Community",
  BRAND: "Brand & digital",
};

export const ACCOUNT_TYPE_LABEL: Labels<string> = {
  HOSPITAL: "Hospital",
  CLINIC: "Clinic",
  NURSING_HOME: "Nursing home",
  DIAGNOSTIC_CENTRE: "Diagnostic centre",
  CORPORATE: "Corporate",
  PSU: "PSU",
  BANK: "Bank",
  EDUCATIONAL: "Educational institution",
  GOVERNMENT: "Government body",
  INSURER: "Insurer",
  TPA: "TPA",
  GOVT_SCHEME: "Government scheme",
  MVT_FACILITATOR: "Medical-travel facilitator",
  INTERNATIONAL_PARTNER: "International partner",
  ASSOCIATION: "Association",
  AMBULANCE: "Ambulance network",
  OTHER: "Other",
};

/** The vertical an account type normally belongs to; used to pre-fill the form. */
export const ACCOUNT_TYPE_VERTICAL: Labels<string> = {
  HOSPITAL: "REFERRAL",
  CLINIC: "REFERRAL",
  NURSING_HOME: "REFERRAL",
  DIAGNOSTIC_CENTRE: "REFERRAL",
  AMBULANCE: "REFERRAL",
  CORPORATE: "CORPORATE",
  PSU: "CORPORATE",
  BANK: "CORPORATE",
  EDUCATIONAL: "CORPORATE",
  GOVERNMENT: "CORPORATE",
  INSURER: "CORPORATE",
  TPA: "CORPORATE",
  GOVT_SCHEME: "CORPORATE",
  MVT_FACILITATOR: "INTERNATIONAL",
  INTERNATIONAL_PARTNER: "INTERNATIONAL",
  ASSOCIATION: "COMMUNITY",
  OTHER: "CORPORATE",
};

export const ACCOUNT_STATUS_LABEL: Labels<string> = {
  PROSPECT: "Prospect",
  ACTIVE: "Active",
  DORMANT: "Dormant",
  INACTIVE: "Inactive",
};
export const ACCOUNT_STATUS_TONE: Record<string, Tone> = {
  PROSPECT: "info",
  ACTIVE: "good",
  DORMANT: "warn",
  INACTIVE: "neutral",
};

export const CONTACT_TYPE_LABEL: Labels<string> = {
  DOCTOR: "Referring doctor",
  KEY_PERSON: "Key person",
  FACILITATOR: "Facilitator",
  COMMUNITY_LEADER: "Community leader",
};

export const CLASS_LABEL: Labels<string> = {
  A_PLUS: "A+",
  A: "A",
  B: "B",
  C: "C",
  UNCLASSIFIED: "—",
};
export const CLASS_TONE: Record<string, Tone> = {
  A_PLUS: "brand",
  A: "info",
  B: "good",
  C: "neutral",
  UNCLASSIFIED: "outline",
};

export const STAGE_LABEL: Labels<string> = {
  NEW: "New",
  CONNECTED: "Connected",
  APPOINTMENT: "Appointment",
  WALKED_IN: "Walked in",
  ADMITTED: "Admitted",
  LOST: "Lost",
};
export const STAGE_TONE: Record<string, Tone> = {
  NEW: "accent",
  CONNECTED: "info",
  APPOINTMENT: "warn",
  WALKED_IN: "brand",
  ADMITTED: "good",
  LOST: "neutral",
};

export const SOURCE_LABEL: Labels<string> = {
  WEBSITE: "Website",
  WHATSAPP: "WhatsApp",
  CALL_CENTRE: "Call centre",
  GOOGLE_ADS: "Google Ads",
  META_ADS: "Meta Ads",
  WALK_IN: "Walk-in",
  DOCTOR_REFERRAL: "Doctor referral",
  CORPORATE: "Corporate",
  INSURANCE: "Insurance",
  CAMP: "Camp",
  EVENT: "Event",
  FACILITATOR: "Facilitator",
  AGGREGATOR: "Aggregator",
  OTHER: "Other",
};

export const LOST_REASON_LABEL: Labels<string> = {
  NOT_REACHABLE: "Not reachable",
  NOT_INTERESTED: "Not interested",
  PRICE: "Price",
  CHOSE_OTHER_HOSPITAL: "Chose another hospital",
  DISTANCE: "Distance",
  DUPLICATE: "Duplicate",
  INVALID: "Invalid enquiry",
  OTHER: "Other",
};

export const OPP_TYPE_LABEL: Labels<string> = {
  CORPORATE_TIEUP: "Corporate tie-up",
  HEALTH_CHECK: "Health-check programme",
  INSURANCE_EMPANELMENT: "Insurance / TPA empanelment",
  GOVT_SCHEME: "Government scheme",
  CLINIC_TIEUP: "Clinic tie-up",
  MVT_PARTNERSHIP: "Medical-travel partnership",
  COMMUNITY_PROGRAMME: "Community programme",
  OTHER: "Other",
};

export const OPP_STAGE_LABEL: Labels<string> = {
  IDENTIFIED: "Identified",
  MEETING: "Meeting",
  REQUIREMENT: "Requirements",
  COSTING: "Costing & approvals",
  QUOTE_SUBMITTED: "Quote submitted",
  WON: "Won",
  LOST: "Lost",
};
export const OPP_STAGE_TONE: Record<string, Tone> = {
  IDENTIFIED: "neutral",
  MEETING: "info",
  REQUIREMENT: "info",
  COSTING: "warn",
  QUOTE_SUBMITTED: "brand",
  WON: "good",
  LOST: "neutral",
};
export const OPP_OPEN_STAGES = ["IDENTIFIED", "MEETING", "REQUIREMENT", "COSTING", "QUOTE_SUBMITTED"] as const;

export const AGREEMENT_TYPE_LABEL: Labels<string> = {
  MOU: "MoU",
  EMPANELMENT: "Empanelment",
  RATE_CONTRACT: "Rate contract",
  FACILITATOR_AGREEMENT: "Facilitator agreement",
};
export const AGREEMENT_STATE_LABEL: Labels<string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  EXPIRING: "Expiring",
  EXPIRED: "Expired",
  RENEWED: "Renewed",
  TERMINATED: "Terminated",
};
export const AGREEMENT_STATE_TONE: Record<string, Tone> = {
  DRAFT: "neutral",
  ACTIVE: "good",
  EXPIRING: "warn",
  EXPIRED: "crit",
  RENEWED: "info",
  TERMINATED: "neutral",
};

export const ACTIVITY_TYPE_LABEL: Labels<string> = {
  VISIT: "Visit",
  CALL: "Call",
  MEETING: "Meeting",
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  TASK: "Task",
  NOTE: "Note",
};

export const CAMPAIGN_STATUS_LABEL: Labels<string> = {
  PROPOSED: "Proposed",
  APPROVED: "Approved",
  GATED: "Gated",
  LIVE: "Live",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const CAMPAIGN_STATUS_TONE: Record<string, Tone> = {
  PROPOSED: "neutral",
  APPROVED: "info",
  GATED: "warn",
  LIVE: "good",
  COMPLETED: "brand",
  CANCELLED: "outline",
};

export const EVENT_TYPE_LABEL: Labels<string> = {
  CME: "CME",
  FOCUS_GROUP: "Focus-group meet",
  MEDICAL_CAMP: "Medical camp",
  HEALTH_TALK: "Health talk",
  FIRST_AID_TRAINING: "First-aid training",
  ROADSHOW: "Roadshow",
  CONFERENCE: "Conference",
  INTERNATIONAL_OPD: "International OPD",
  OTHER: "Other",
};
export const EVENT_STATUS_LABEL: Labels<string> = {
  PLANNED: "Planned",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const EVENT_STATUS_TONE: Record<string, Tone> = {
  PLANNED: "info",
  COMPLETED: "good",
  CANCELLED: "outline",
};

export const TARGET_METRIC_LABEL: Labels<string> = {
  REVENUE: "Revenue (₹)",
  ENQUIRIES: "Enquiries",
  WALK_INS: "Walk-ins",
  ADMISSIONS: "Admissions",
  DOCTOR_VISITS: "Referral doctors met",
  CMES: "CMEs",
  CAMPS: "Camps & first-aid trainings",
  NEW_TIEUPS: "New tie-ups",
  INTERNATIONAL_ADMISSIONS: "International admissions",
  MARKETING_SPEND: "Marketing spend (₹)",
};

/** `[value, label]` pairs for a <select>, in declaration order. */
export function options(labels: Record<string, string>): { value: string; label: string }[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}
