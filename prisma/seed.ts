/**
 * Seeds the database.
 *
 * Always: reference data (territories, specialities) and, when SEED_ADMIN_EMAIL and
 * SEED_ADMIN_PASSWORD are set, the first administrator. Safe to run again.
 *
 * With SEED_DEMO=1: a fictional dataset for demonstrations and training — demo users (sharing
 * SEED_DEMO_PASSWORD), referring doctors, accounts, six months of enquiries, visits, campaigns,
 * events, tie-ups and agreements. Every person and organisation is invented, and phone numbers
 * start with 5 so they cannot be real Indian mobiles. Never load it into a production database.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../lib/generated/prisma/client";
import { hashPassword, passwordProblem } from "../lib/auth/password";
import { DAY_MS, istParts, startOfDay, startOfMonth } from "../lib/dates";
import { enquiryRef, timestampsForStage, type EnquiryStage } from "../lib/metrics";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

/* ───────── Reference data ───────── */

const TERRITORIES = [
  { name: "Kochi city", towns: ["Maradu", "Vyttila", "Kadavanthra", "Edappally", "Fort Kochi", "Tripunithura", "Kakkanad"] },
  { name: "Aluva – Angamaly", towns: ["Aluva", "Angamaly", "Paravur", "Kalady", "Perumbavoor"] },
  { name: "Muvattupuzha – Kothamangalam", towns: ["Muvattupuzha", "Kothamangalam", "Kolenchery", "Piravom"] },
  { name: "Cherthala – Alappuzha", towns: ["Cherthala", "Alappuzha", "Aroor", "Kayamkulam"] },
  { name: "Kottayam", towns: ["Kottayam", "Pala", "Changanassery", "Vaikom"] },
  { name: "Thrissur", towns: ["Thrissur", "Chalakudy", "Irinjalakuda", "Kodungallur"] },
  { name: "Idukki", towns: ["Thodupuzha", "Kattappana", "Adimali"] },
  { name: "Kollam – Pathanamthitta", towns: ["Kollam", "Thiruvalla", "Pathanamthitta"] },
  { name: "Malabar", towns: ["Kozhikode", "Kannur", "Malappuram", "Palakkad"] },
  { name: "International", towns: ["Malé", "Muscat", "Salalah", "Dubai", "Nairobi", "Dhaka"] },
];

const SPECIALTIES = [
  "Cardiology & CTVS",
  "Orthopaedics & Spine",
  "Oncology",
  "Neurosciences",
  "Gastro, HPB & Liver",
  "Nephrology & Urology",
  "Endocrinology & Metabolic",
  "Pulmonology",
  "Obstetrics & Gynaecology",
  "Paediatrics & Neonatology",
  "ENT",
  "General Medicine",
  "General Surgery",
  "Emergency & Trauma",
  "Health Checks",
];

async function seedReference() {
  for (const [sort, t] of TERRITORIES.entries()) {
    await prisma.territory.upsert({ where: { name: t.name }, create: { name: t.name, sort }, update: { sort } });
  }
  for (const [sort, name] of SPECIALTIES.entries()) {
    await prisma.specialty.upsert({ where: { name }, create: { name, sort }, update: { sort } });
  }
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  if (email && password) {
    const problem = passwordProblem(password);
    if (problem) throw new Error(`SEED_ADMIN_PASSWORD: ${problem}`);
    const existing = await prisma.user.findUnique({ where: { email } });
    if (!existing) {
      await prisma.user.create({
        data: { email, name: "CRM Administrator", role: "ADMIN", designation: "Administrator", passwordHash: await hashPassword(password) },
      });
      console.log(`Created administrator ${email}`);
    }
  } else if ((await prisma.user.count()) === 0) {
    console.warn("No users exist. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD and run the seed again.");
  }
}

/* ───────── Demo data ───────── */

/** Deterministic random numbers, so the demo looks the same on every machine. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A create-many row whose listed date fields are real Dates, so the generator can do arithmetic on them. */
type Dated<T, Required extends keyof T, Optional extends keyof T = never> = Omit<T, Required | Optional> & { [K in Required]: Date } & { [K in Optional]?: Date | null };

const rand = mulberry32(20261101);
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const chance = (p: number) => rand() < p;
function weighted<T>(pairs: readonly (readonly [T, number])[]): T {
  const total = pairs.reduce((sum, [, w]) => sum + w, 0);
  let r = rand() * total;
  for (const [value, w] of pairs) if ((r -= w) <= 0) return value;
  return pairs[pairs.length - 1][0];
}
let phoneCounter = 10000;
/** Starts with 5: not a valid Indian mobile, so it cannot belong to anyone. */
const fakeMobile = () => `55500${String(phoneCounter++).padStart(5, "0")}`;

const FIRST = ["Anil", "Biju", "Deepa", "Suresh", "Latha", "Rajesh", "Priya", "Vinod", "Smitha", "Manoj", "Asha", "Jacob", "Sunil", "Rekha", "Faisal", "Shameer", "Nisha", "Arun", "Divya", "Hari", "Lakshmi", "Abdul", "Fathima", "Meera", "Rahul", "Sandeep", "Anju", "Binu", "Cyril", "Dhanya", "Gopakumar", "Indu", "Jayan", "Kavitha", "Lijo", "Mini", "Naveen", "Prakash", "Rani", "Sajith", "Tessy", "Vidya", "Zubair", "Noushad", "Sreeja", "Ramesh", "Beena", "Shaji", "Sindhu", "Ajith", "Girish", "Jisha", "Roy", "Seena", "Tony"];
const LAST = ["Nair", "Menon", "Pillai", "Varghese", "Kurian", "Mathew", "Joseph", "George", "Koshy", "Panicker", "Warrier", "Kumar", "Das", "Rahman", "Hameed", "Chacko", "Philip", "Abraham", "Cherian", "Iyer", "Shenoy", "Pai", "Kamath", "Kurup", "Antony", "Sebastian", "Paul", "John", "Babu", "Mohan", "Rajan", "Haridas", "Salim", "Basheer", "Xavier", "Thampi"];
const personName = () => `${pick(FIRST)} ${pick(LAST)}`;

const PLACE_WORDS = ["Nilavu", "Thanal", "Mazhavil", "Kayaloram", "Pulari", "Thulasi", "Chembakam", "Mandaram", "Kanikonna", "Ilanji", "Neelambari", "Ponveyil", "Arayal", "Thamara", "Chandanam", "Kadalora", "Vellaram", "Mullappoo", "Punnai", "Aambal"];

async function seedDemo() {
  if ((await prisma.setting.findUnique({ where: { key: "demoData" } }))?.value === true) {
    console.log("Demo data already present; skipping.");
    return;
  }
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "";
  const problem = passwordProblem(demoPassword);
  if (problem) throw new Error(`SEED_DEMO_PASSWORD: ${problem}`);
  const passwordHash = await hashPassword(demoPassword);

  const now = new Date();
  const territories = await prisma.territory.findMany({ orderBy: { sort: "asc" } });
  const specialties = await prisma.specialty.findMany({ orderBy: { sort: "asc" } });
  const terr = (name: string) => territories.find((t) => t.name === name)!;
  const spec = (name: string) => specialties.find((s) => s.name === name)!;
  const townsOf = (territoryId: string) => TERRITORIES.find((t) => t.name === territories.find((x) => x.id === territoryId)!.name)!.towns;

  /* Users */
  type U = { email: string; name: string; role: Prisma.UserCreateManyInput["role"]; vertical?: Prisma.UserCreateManyInput["vertical"]; designation: string; territory?: string };
  const userDefs: U[] = [
    { email: "leadership@lakeshore.demo", name: "Leadership View", role: "LEADERSHIP", designation: "Chief Operating Officer" },
    { email: "bd.head@lakeshore.demo", name: "Meera Thampi", role: "BD_HEAD", designation: "Head – Business Development" },
    { email: "referral.manager@lakeshore.demo", name: "Girish Panicker", role: "BD_MANAGER", vertical: "REFERRAL", designation: "Sr. Manager – Healthcare Promotions" },
    { email: "ref.kochi@lakeshore.demo", name: "Ajith Kurup", role: "BD_EXECUTIVE", vertical: "REFERRAL", designation: "Executive – Healthcare Promotions", territory: "Kochi city" },
    { email: "ref.aluva@lakeshore.demo", name: "Jisha Antony", role: "BD_EXECUTIVE", vertical: "REFERRAL", designation: "Executive – Healthcare Promotions", territory: "Aluva – Angamaly" },
    { email: "ref.muvattupuzha@lakeshore.demo", name: "Roy Cherian", role: "BD_EXECUTIVE", vertical: "REFERRAL", designation: "Sr. Executive – Healthcare Promotions", territory: "Muvattupuzha – Kothamangalam" },
    { email: "ref.alappuzha@lakeshore.demo", name: "Seena Basheer", role: "BD_EXECUTIVE", vertical: "REFERRAL", designation: "Executive – Healthcare Promotions", territory: "Cherthala – Alappuzha" },
    { email: "ref.kottayam@lakeshore.demo", name: "Tony Xavier", role: "BD_EXECUTIVE", vertical: "REFERRAL", designation: "Asst. Manager – Healthcare Promotions", territory: "Kottayam" },
    { email: "corporate.manager@lakeshore.demo", name: "Sindhu Warrier", role: "BD_MANAGER", vertical: "CORPORATE", designation: "Sr. Manager – Insurance & Corporate" },
    { email: "corporate.exec@lakeshore.demo", name: "Naveen Shenoy", role: "BD_EXECUTIVE", vertical: "CORPORATE", designation: "Executive – Corporate Relations" },
    { email: "insurance.exec@lakeshore.demo", name: "Beena Koshy", role: "BD_EXECUTIVE", vertical: "CORPORATE", designation: "Executive – Insurance" },
    { email: "international.manager@lakeshore.demo", name: "Zubair Salim", role: "BD_MANAGER", vertical: "INTERNATIONAL", designation: "Manager – International Business", territory: "International" },
    { email: "international.exec@lakeshore.demo", name: "Fathima Rahman", role: "BD_EXECUTIVE", vertical: "INTERNATIONAL", designation: "Executive – International Business", territory: "International" },
    { email: "community.exec@lakeshore.demo", name: "Shaji Babu", role: "BD_EXECUTIVE", vertical: "COMMUNITY", designation: "Executive – Community Health" },
    { email: "marketing.manager@lakeshore.demo", name: "Divya Menon", role: "MARKETING_MANAGER", vertical: "BRAND", designation: "Manager – Marketing & Communications" },
    { email: "marketing.exec@lakeshore.demo", name: "Rahul Pai", role: "MARKETING_EXECUTIVE", vertical: "BRAND", designation: "Executive – Digital Marketing" },
    { email: "enquiry.desk1@lakeshore.demo", name: "Anju Philip", role: "ENQUIRY_DESK", vertical: "BRAND", designation: "Enquiry Desk" },
    { email: "enquiry.desk2@lakeshore.demo", name: "Lijo Mathew", role: "ENQUIRY_DESK", vertical: "BRAND", designation: "Enquiry Desk" },
  ];
  await prisma.user.createMany({
    data: userDefs.map((u) => ({
      email: u.email,
      name: u.name,
      role: u.role,
      vertical: u.vertical ?? null,
      designation: u.designation,
      territoryId: u.territory ? terr(u.territory).id : null,
      passwordHash,
    })),
    skipDuplicates: true,
  });
  const users = await prisma.user.findMany();
  const user = (email: string) => users.find((u) => u.email === email)!;
  const refExecs = users.filter((u) => u.role === "BD_EXECUTIVE" && u.vertical === "REFERRAL");
  const desk = users.filter((u) => u.role === "ENQUIRY_DESK");
  const corpTeam = [user("corporate.exec@lakeshore.demo"), user("insurance.exec@lakeshore.demo"), user("corporate.manager@lakeshore.demo")];
  const intlTeam = [user("international.exec@lakeshore.demo"), user("international.manager@lakeshore.demo")];
  const community = user("community.exec@lakeshore.demo");
  const marketingTeam = [user("marketing.manager@lakeshore.demo"), user("marketing.exec@lakeshore.demo")];

  /** Territories without their own executive are covered from the nearest one. */
  const coverage: Record<string, string> = {
    Thrissur: "ref.aluva@lakeshore.demo",
    Idukki: "ref.muvattupuzha@lakeshore.demo",
    "Kollam – Pathanamthitta": "ref.kottayam@lakeshore.demo",
    Malabar: "ref.aluva@lakeshore.demo",
  };
  const ownerOfTerritory = (territoryId: string) => {
    const t = territories.find((x) => x.id === territoryId)!;
    return refExecs.find((u) => u.territoryId === territoryId) ?? user(coverage[t.name] ?? "ref.kochi@lakeshore.demo");
  };

  /* Accounts */
  const accounts: Prisma.AccountCreateManyInput[] = [];
  const addAccount = (a: Omit<Prisma.AccountCreateManyInput, "id">) => {
    const id = randomUUID();
    accounts.push({ id, ...a });
    return id;
  };
  const domesticTerritories = territories.filter((t) => t.name !== "International");
  const referralTerritoryWeights = [5, 4, 3, 4, 3, 2, 1, 1, 1];
  const usedNames = new Set<string>();
  const referralKinds = [
    ["CLINIC", "Family Clinic"],
    ["CLINIC", "Medical Centre"],
    ["CLINIC", "Polyclinic"],
    ["NURSING_HOME", "Nursing Home"],
    ["HOSPITAL", "Hospital"],
    ["DIAGNOSTIC_CENTRE", "Diagnostics"],
  ] as const;
  const referralAccountIds: string[] = [];
  for (let i = 0; i < 46; i++) {
    const territory = weighted(domesticTerritories.map((t, index) => [t, referralTerritoryWeights[index]] as const));
    const [type, suffix] = weighted<(typeof referralKinds)[number]>([
      [referralKinds[0], 4], [referralKinds[1], 3], [referralKinds[2], 2], [referralKinds[3], 3], [referralKinds[4], 3], [referralKinds[5], 1],
    ]);
    let name = `${pick(PLACE_WORDS)} ${suffix}`;
    while (usedNames.has(name)) name = `${pick(PLACE_WORDS)} ${suffix}`;
    usedNames.add(name);
    const city = pick(townsOf(territory.id));
    referralAccountIds.push(
      addAccount({
        name: `${name}, ${city}`, type, vertical: "REFERRAL", status: chance(0.85) ? "ACTIVE" : "DORMANT",
        territoryId: territory.id, city, phone: fakeMobile(), ownerId: ownerOfTerritory(territory.id).id,
        createdAt: new Date(now.getTime() - int(200, 900) * DAY_MS),
      }),
    );
  }
  const kochi = terr("Kochi city").id;
  const corporateDefs: [string, Prisma.AccountCreateManyInput["type"], number][] = [
    ["Kayal Software Labs", "CORPORATE", 1800], ["Vypin Marine Exports", "CORPORATE", 420], ["Periyar Polymers", "CORPORATE", 650],
    ["Spice Route Foods", "CORPORATE", 900], ["Backwater Hospitality Group", "CORPORATE", 1200], ["Western Ghats Cements", "CORPORATE", 760],
    ["Arabian Coast Shipping Agencies", "CORPORATE", 310], ["Infocity Analytics", "CORPORATE", 2400], ["Greenline Motors", "CORPORATE", 540],
    ["Keralam Textile Mills", "CORPORATE", 1100], ["Harbour Engineering Works", "CORPORATE", 880], ["Thekkady Resorts & Spas", "CORPORATE", 260],
    ["Coastal Petro Refinery", "PSU", 3200], ["State Inland Navigation Corporation", "PSU", 1400], ["Southern Fertilisers Ltd", "PSU", 2100],
    ["Travancore People's Co-operative Bank", "BANK", 950], ["Malanad Gramin Bank", "BANK", 700],
    ["Sahya College of Engineering", "EDUCATIONAL", 380], ["Vembanad Public School", "EDUCATIONAL", 160],
    ["District Police Welfare Society", "GOVERNMENT", 2600],
  ];
  const corporateAccountIds = corporateDefs.map(([name, type, employeeCount], i) =>
    addAccount({
      name, type, vertical: "CORPORATE", status: i % 5 === 0 ? "PROSPECT" : "ACTIVE", territoryId: kochi, city: pick(["Kakkanad", "Edappally", "Kalamassery", "Willingdon Island", "Aluva"]),
      employeeCount, phone: fakeMobile(), ownerId: corpTeam[i % 2 === 0 ? 0 : 2].id, createdAt: new Date(now.getTime() - int(120, 800) * DAY_MS),
    }),
  );
  const payerDefs: [string, Prisma.AccountCreateManyInput["type"]][] = [
    ["Suraksha General Insurance", "INSURER"], ["Arogya Health Insurance", "INSURER"], ["Sahyadri Assurance", "INSURER"],
    ["MediBridge TPA", "TPA"], ["CareLink TPA", "TPA"], ["HealthPath TPA Services", "TPA"],
    ["ECHS", "GOVT_SCHEME"], ["CGHS", "GOVT_SCHEME"], ["ESI Corporation", "GOVT_SCHEME"], ["State health insurance scheme", "GOVT_SCHEME"],
  ];
  const payerAccountIds = payerDefs.map(([name, type]) =>
    addAccount({ name, type, vertical: "CORPORATE", status: "ACTIVE", territoryId: kochi, city: "Kochi", ownerId: corpTeam[1].id, createdAt: new Date(now.getTime() - int(300, 900) * DAY_MS) }),
  );
  const intlTerritory = terr("International").id;
  const intlDefs: [string, Prisma.AccountCreateManyInput["type"], string, string][] = [
    ["Malé MedConnect", "MVT_FACILITATOR", "Malé", "Maldives"], ["Island Care Travel", "MVT_FACILITATOR", "Malé", "Maldives"],
    ["Muscat Care Journeys", "MVT_FACILITATOR", "Muscat", "Oman"], ["Salalah Health Travels", "MVT_FACILITATOR", "Salalah", "Oman"],
    ["Gulf Wellness Facilitators", "MVT_FACILITATOR", "Dubai", "United Arab Emirates"], ["Nairobi MedBridge", "MVT_FACILITATOR", "Nairobi", "Kenya"],
    ["Dhaka Health Voyages", "MVT_FACILITATOR", "Dhaka", "Bangladesh"],
    ["Atoll Polyclinic", "INTERNATIONAL_PARTNER", "Malé", "Maldives"], ["Al Rihla Medical Centre", "INTERNATIONAL_PARTNER", "Muscat", "Oman"],
    ["Crescent International Assurance", "INTERNATIONAL_PARTNER", "Dubai", "United Arab Emirates"],
  ];
  const intlAccountIds = intlDefs.map(([name, type, city, country], i) =>
    addAccount({ name, type, vertical: "INTERNATIONAL", status: i === 5 ? "PROSPECT" : "ACTIVE", territoryId: intlTerritory, city, country, ownerId: intlTeam[i % 2].id, createdAt: new Date(now.getTime() - int(150, 700) * DAY_MS) }),
  );
  const communityNames = ["Maradu Residents' Association", "Panangad Seniors' Forum", "Kumbalam Merchants' Association", "Nettoor Women's Collective", "Thevara Service Club", "Kundannoor Apartment Owners' Association", "Aroor Fishermen's Co-operative", "Tripunithura Cultural Forum"];
  const communityAccountIds = communityNames.map((name) =>
    addAccount({ name, type: "ASSOCIATION", vertical: "COMMUNITY", status: "ACTIVE", territoryId: kochi, city: name.split(" ")[0], ownerId: community.id, createdAt: new Date(now.getTime() - int(100, 600) * DAY_MS) }),
  );
  await prisma.account.createMany({ data: accounts });
  const accountById = new Map(accounts.map((a) => [a.id!, a]));

  /* Contacts: referring doctors and key people */
  const contacts: Prisma.ContactCreateManyInput[] = [];
  /** Hidden referral rate per doctor (patients a month); it drives the classes the app derives. */
  const doctorRate = new Map<string, number>();
  const doctorSpecialties = [
    ["General Medicine", 9], ["General Surgery", 3], ["Cardiology & CTVS", 3], ["Orthopaedics & Spine", 3], ["Paediatrics & Neonatology", 2],
    ["Obstetrics & Gynaecology", 2], ["Neurosciences", 2], ["Gastro, HPB & Liver", 2], ["Nephrology & Urology", 2], ["Endocrinology & Metabolic", 2], ["Pulmonology", 1], ["ENT", 1], ["Oncology", 1],
  ] as const;
  const quals = ["MBBS", "MBBS, MD", "MBBS, DNB", "MBBS, MS", "MBBS, DCH", "MBBS, DGO", "MBBS, MD, DM"];
  const rateTiers = [[24, 1.4], [12.5, 4], [6.5, 11], [2.2, 46], [0.25, 20], [0, 18]] as const;
  const addDoctor = (accountId: string | null, territoryId: string, city: string) => {
    const id = randomUUID();
    const tier = weighted(rateTiers);
    doctorRate.set(id, tier === 0 ? 0 : tier * (0.8 + rand() * 0.45));
    contacts.push({
      id, type: "DOCTOR", name: `Dr. ${personName()}`, qualification: pick(quals), registrationNo: `DEMO-${int(10000, 99999)}`,
      specialtyId: spec(weighted(doctorSpecialties)).id, accountId, territoryId, city, mobile: fakeMobile(),
      ownerId: ownerOfTerritory(territoryId).id, createdAt: new Date(now.getTime() - int(200, 800) * DAY_MS),
    });
  };
  for (const accountId of referralAccountIds) {
    const account = accountById.get(accountId)!;
    const count = account.type === "HOSPITAL" ? int(3, 5) : account.type === "NURSING_HOME" ? int(2, 3) : account.type === "DIAGNOSTIC_CENTRE" ? 1 : int(1, 2);
    for (let i = 0; i < count; i++) addDoctor(accountId, account.territoryId!, account.city!);
  }
  for (let i = 0; i < 18; i++) {
    const territory = weighted(domesticTerritories.map((t, index) => [t, referralTerritoryWeights[index]] as const));
    addDoctor(null, territory.id, pick(townsOf(territory.id)));
  }
  const keyRoles: Record<string, string[]> = {
    CORPORATE: ["Head – HR", "Manager – Admin", "Company Medical Officer"],
    PAYER: ["Regional Manager – Provider Network", "Claims Manager"],
    INTERNATIONAL: ["Director", "Patient Coordinator"],
    COMMUNITY: ["Secretary", "President"],
  };
  const addKeyPeople = (ids: string[], group: keyof typeof keyRoles, type: Prisma.ContactCreateManyInput["type"]) => {
    for (const accountId of ids) {
      const account = accountById.get(accountId)!;
      for (const designation of keyRoles[group].slice(0, chance(0.5) ? 2 : 1)) {
        contacts.push({
          id: randomUUID(), type, name: personName(), designation, accountId, territoryId: account.territoryId, city: account.city,
          mobile: fakeMobile(), ownerId: account.ownerId, createdAt: new Date(now.getTime() - int(100, 600) * DAY_MS),
        });
      }
    }
  };
  addKeyPeople(corporateAccountIds, "CORPORATE", "KEY_PERSON");
  addKeyPeople(payerAccountIds, "PAYER", "KEY_PERSON");
  addKeyPeople(intlAccountIds, "INTERNATIONAL", "FACILITATOR");
  addKeyPeople(communityAccountIds, "COMMUNITY", "COMMUNITY_LEADER");
  const doctors = contacts.filter((c) => c.type === "DOCTOR");

  /* Campaigns */
  type CampaignDef = { name: string; stream: string; head: string; specialty?: string; channel: string; monthOffset: number; months?: number; budget: number; targetEnquiries?: number; kpi: string; digital?: boolean };
  const campaignDefs: CampaignDef[] = [];
  for (let offset = -5; offset <= 1; offset++) {
    const month = istParts(startOfMonth(now, offset)).month;
    const dept = ["Cardiology & CTVS", "Orthopaedics & Spine", "Endocrinology & Metabolic", "Neurosciences", "Gastro, HPB & Liver", "Oncology", "Nephrology & Urology"][(month + 12) % 7];
    campaignDefs.push(
      { name: `Department of the month – ${dept}`, stream: "Department of the month", head: "Performance digital", specialty: dept, channel: "Search, social, video", monthOffset: offset, budget: int(8, 14) * 100_000, targetEnquiries: int(140, 220), kpi: "Enquiries and walk-ins for the department's packages", digital: true },
      { name: "Heart check package – always on", stream: "Always-on demand", head: "Performance digital", specialty: "Cardiology & CTVS", channel: "Search, social", monthOffset: offset, budget: int(2, 4) * 100_000, targetEnquiries: int(60, 90), kpi: "Enquiries; walk-ins", digital: true },
      { name: "Joint pain clinic – always on", stream: "Always-on demand", head: "Performance digital", specialty: "Orthopaedics & Spine", channel: "Search, social", monthOffset: offset, budget: int(2, 3) * 100_000, targetEnquiries: int(50, 80), kpi: "Enquiries; consultations booked", digital: true },
      { name: "Executive health checks", stream: "Always-on demand", head: "Speciality packages & camps", specialty: "Health Checks", channel: "Search, corporate mailers", monthOffset: offset, budget: int(1, 2) * 100_000, targetEnquiries: int(40, 70), kpi: "Health checks booked", digital: true },
      { name: "Brand campaign – outdoor and radio", stream: "Brand & reputation", head: "Brand campaign & outdoor", channel: "Outdoor, radio", monthOffset: offset, budget: int(14, 20) * 100_000, kpi: "Sites live; spots aired" },
      { name: "Reviews and reputation programme", stream: "Brand & reputation", head: "Reputation, PR & reviews", channel: "PR, reviews", monthOffset: offset, budget: int(3, 4) * 100_000, kpi: "Earned stories; new reviews; rating" },
      { name: "Referral CME calendar", stream: "Referral & corporate", head: "Referral CMEs & doctor engagement", channel: "CMEs, round-tables", monthOffset: offset, budget: int(2, 3) * 100_000, kpi: "Doctors attending; referrals tagged" },
      { name: "International digital – island and Gulf markets", stream: "International", head: "International", channel: "Search, social, messaging", monthOffset: offset, budget: int(1, 2) * 100_000 + 50_000, targetEnquiries: int(30, 50), kpi: "International enquiries; admissions", digital: true },
    );
  }
  const oneOffs: CampaignDef[] = [
    { name: "World Heart Day – screening week", stream: "Health day", head: "Speciality packages & camps", specialty: "Cardiology & CTVS", channel: "Camp, social", monthOffset: -2, budget: 350_000, targetEnquiries: 120, kpi: "People screened; follow-up consultations", digital: true },
    { name: "World Diabetes Day – know your numbers", stream: "Health day", head: "Speciality packages & camps", specialty: "Endocrinology & Metabolic", channel: "Camp, social", monthOffset: 0, budget: 300_000, targetEnquiries: 150, kpi: "People screened; clinic enrolments", digital: true },
    { name: "Breast cancer awareness month", stream: "Health day", head: "Speciality packages & camps", specialty: "Oncology", channel: "Talks, social", monthOffset: -1, budget: 280_000, targetEnquiries: 90, kpi: "Screenings booked", digital: true },
    { name: "Stroke-ready clinic launch", stream: "Clinic launch", head: "Clinic launches & events", specialty: "Neurosciences", channel: "Launch event, digital", monthOffset: -1, budget: 450_000, targetEnquiries: 110, kpi: "Launch enquiries; first-month consultations", digital: true },
    { name: "Liver wellness clinic launch", stream: "Clinic launch", head: "Clinic launches & events", specialty: "Gastro, HPB & Liver", channel: "Launch event, digital", monthOffset: 0, budget: 420_000, targetEnquiries: 100, kpi: "Launch enquiries; packages sold", digital: true },
    { name: "Sleep study at home – launch", stream: "Clinic launch", head: "Clinic launches & events", specialty: "Pulmonology", channel: "Digital", monthOffset: 1, budget: 200_000, targetEnquiries: 60, kpi: "Studies booked", digital: true },
    { name: "Community health yatra", stream: "Community", head: "Community", channel: "Camps, talks", monthOffset: -3, months: 3, budget: 250_000, kpi: "Camps held; people reached" },
    { name: "Results-linked digital top-up", stream: "Always-on demand", head: "Contingency", channel: "Search, social", monthOffset: 1, budget: 2_500_000, kpi: "Released only if cost per enquiry and walk-in rate hit target" },
    { name: "Regional medical conference sponsorship", stream: "Referral & corporate", head: "Conferences & sponsorships", channel: "Conference stall", monthOffset: -1, budget: 500_000, kpi: "Doctors met at the stall" },
  ];
  campaignDefs.push(...oneOffs);
  const campaigns: (Dated<Prisma.CampaignCreateManyInput, "goLiveDate" | "endDate"> & { _def: CampaignDef })[] = campaignDefs.map((def, i) => {
    const goLive = startOfMonth(now, def.monthOffset);
    const end = new Date(startOfMonth(now, def.monthOffset + (def.months ?? 1)).getTime() - DAY_MS);
    const status = def.head === "Contingency" ? "GATED" : end.getTime() + DAY_MS <= now.getTime() ? "COMPLETED" : goLive <= now ? "LIVE" : def.monthOffset === 1 && chance(0.5) ? "PROPOSED" : "APPROVED";
    const spent = status === "COMPLETED" ? Math.round((def.budget * (0.86 + rand() * 0.2)) / 1000) * 1000 : status === "LIVE" ? Math.round((def.budget * 0.6 * (0.8 + rand() * 0.3)) / 1000) * 1000 : 0;
    const p = istParts(goLive);
    return {
      id: randomUUID(), code: `C${String(p.year % 100)}${String(p.month + 1).padStart(2, "0")}-${String(i + 1).padStart(3, "0")}`,
      name: def.name, stream: def.stream, budgetHead: def.head, specialtyId: def.specialty ? spec(def.specialty).id : null, channel: def.channel,
      status, goLiveDate: goLive, endDate: end, prepStartDate: new Date(goLive.getTime() - 21 * DAY_MS),
      kpiTarget: def.kpi, targetEnquiries: def.targetEnquiries ?? null, targetWalkIns: def.targetEnquiries ? Math.round(def.targetEnquiries * 0.5) : null,
      budget: def.budget, actualSpend: spent, ownerId: (def.stream === "International" ? intlTeam[1] : def.stream === "Referral & corporate" ? user("referral.manager@lakeshore.demo") : def.stream === "Community" ? community : marketingTeam[i % 2]).id,
      resultNote: status === "COMPLETED" && chance(0.4) ? "Priced, doctor-led offer converted better than the free screening." : null,
      _def: def,
    };
  });
  await prisma.campaign.createMany({ data: campaigns.map(({ _def, ...c }) => { void _def; return c; }) });

  /* Events */
  type Ev = Dated<Prisma.EventCreateManyInput, "date">;
  const events: Ev[] = [];
  const attendees: Prisma.EventAttendeeCreateManyInput[] = [];
  const referralManager = user("referral.manager@lakeshore.demo");
  const cmeTopics = ["Managing chest pain in primary care", "When to refer: chronic kidney disease", "Diabetes escalation pathways", "Stroke: the first hour", "Back pain red flags", "Fatty liver in general practice", "Early cancer warning signs"];
  for (let offset = -5; offset <= 1; offset++) {
    const monthStart = startOfMonth(now, offset);
    const dayIn = (d: number, h = 18) => new Date(monthStart.getTime() + (d - 1) * DAY_MS + h * 3600_000);
    const mk = (e: Omit<Ev, "id" | "status">) => {
      const id = randomUUID();
      const done = e.date < now;
      events.push({ id, status: done ? "COMPLETED" : "PLANNED", ...e, attendeeCount: done ? e.attendeeCount : null, screenedCount: done ? e.screenedCount : null, actualSpend: done ? e.actualSpend : null });
      return { id, done };
    };
    const cmeTerritory = pick(domesticTerritories.slice(0, 6));
    const cmeSpec = pick(["Cardiology & CTVS", "Nephrology & Urology", "Endocrinology & Metabolic", "Neurosciences", "Orthopaedics & Spine", "Gastro, HPB & Liver", "Oncology"]);
    const cme = mk({
      name: `CME: ${pick(cmeTopics)}`, type: "CME", date: dayIn(int(8, 24), 19), venue: "Hotel conference hall", city: pick(townsOf(cmeTerritory.id)), territoryId: cmeTerritory.id,
      specialtyId: spec(cmeSpec).id, ownerId: referralManager.id, expectedAttendees: 60, attendeeCount: int(38, 72), budget: 150_000, actualSpend: int(120, 165) * 1000,
      campaignId: campaigns.find((c) => c._def.name === "Referral CME calendar" && c._def.monthOffset === offset)?.id,
    });
    if (cme.done) {
      const pool = doctors.filter((d) => d.territoryId === cmeTerritory.id || chance(0.15));
      for (const d of pool.slice(0, int(18, 34))) attendees.push({ eventId: cme.id, contactId: d.id! });
    }
    if (offset % 2 === 0) {
      const t = pick(domesticTerritories.slice(0, 5));
      mk({ name: "Focus-group meet with consultants", type: "FOCUS_GROUP", date: dayIn(int(3, 27), 19), venue: "Hospital boardroom", city: "Maradu", territoryId: t.id, ownerId: ownerOfTerritory(t.id).id, expectedAttendees: 15, attendeeCount: int(9, 16), budget: 40_000, actualSpend: int(30, 45) * 1000 });
    }
    for (let i = 0; i < int(2, 3); i++) {
      const host = pick(communityAccountIds);
      const campSpec = pick(["Cardiology & CTVS", "Endocrinology & Metabolic", "Orthopaedics & Spine", "General Medicine", "Oncology"]);
      const camp = mk({
        name: `${campSpec.split(" ")[0]} screening camp – ${accountById.get(host)!.city}`, type: "MEDICAL_CAMP", date: dayIn(int(2, 27), 9), venue: "Community hall", city: accountById.get(host)!.city, territoryId: kochi,
        specialtyId: spec(campSpec).id, accountId: host, ownerId: community.id, expectedAttendees: 150, attendeeCount: int(80, 190), screenedCount: int(60, 150), budget: 60_000, actualSpend: int(45, 70) * 1000,
        campaignId: campaigns.find((c) => c._def.stream === "Community" && c._def.monthOffset <= offset && offset < c._def.monthOffset + (c._def.months ?? 1))?.id,
      });
      if (camp.done) for (let k = 0; k < int(8, 16); k++) attendees.push({ eventId: camp.id, name: personName(), mobile: fakeMobile() });
    }
    const corpHost = pick(corporateAccountIds);
    mk({ name: `Health talk – ${accountById.get(corpHost)!.name}`, type: "HEALTH_TALK", date: dayIn(int(4, 26), 15), venue: "Client premises", city: accountById.get(corpHost)!.city, territoryId: kochi, accountId: corpHost, ownerId: corpTeam[0].id, expectedAttendees: 80, attendeeCount: int(40, 110), budget: 20_000, actualSpend: int(12, 22) * 1000 });
    if (offset % 2 !== 0) {
      const host = pick([...corporateAccountIds, ...communityAccountIds]);
      mk({ name: `First-aid and CPR training – ${accountById.get(host)!.name}`, type: "FIRST_AID_TRAINING", date: dayIn(int(5, 25), 10), venue: "Client premises", city: accountById.get(host)!.city, territoryId: kochi, accountId: host, specialtyId: spec("Emergency & Trauma").id, ownerId: community.id, expectedAttendees: 40, attendeeCount: int(25, 48), budget: 15_000, actualSpend: int(10, 16) * 1000 });
    }
  }
  events.push(
    { id: randomUUID(), name: "Specialist OPD camp – Muscat", type: "INTERNATIONAL_OPD", status: "COMPLETED", date: new Date(startOfMonth(now, -2).getTime() + 11 * DAY_MS), venue: "Partner medical centre", city: "Muscat", territoryId: intlTerritory, accountId: intlAccountIds[8], ownerId: intlTeam[1].id, expectedAttendees: 80, attendeeCount: 74, screenedCount: 74, budget: 300_000, actualSpend: 288_000 },
    { id: randomUUID(), name: "Medical-travel roadshow – Malé", type: "ROADSHOW", status: "PLANNED", date: new Date(startOfMonth(now, 1).getTime() + 19 * DAY_MS), venue: "City convention centre", city: "Malé", territoryId: intlTerritory, accountId: intlAccountIds[0], ownerId: intlTeam[1].id, expectedAttendees: 200, budget: 450_000 },
    { id: randomUUID(), name: "Regional medical conference – stall", type: "CONFERENCE", status: "COMPLETED", date: new Date(startOfMonth(now, -1).getTime() + 18 * DAY_MS), venue: "Convention centre", city: "Kochi", territoryId: kochi, ownerId: referralManager.id, expectedAttendees: 300, attendeeCount: 260, budget: 500_000, actualSpend: 500_000, campaignId: campaigns.find((c) => c._def.head === "Conferences & sponsorships")?.id },
  );
  await prisma.contact.createMany({ data: contacts });
  await prisma.event.createMany({ data: events });

  /* Enquiries */
  type E = Dated<Prisma.EnquiryCreateManyInput, "createdAt", "connectedAt" | "walkedInAt" | "admittedAt" | "closedAt" | "appointmentAt" | "feedbackSentAt" | "updatedAt">;
  const enquiries: E[] = [];
  const patients: Prisma.PatientCreateManyInput[] = [];
  const interests: Record<string, string[]> = {
    "Cardiology & CTVS": ["Heart check package", "Angioplasty cost", "Second opinion on bypass", "Chest pain consultation"],
    "Orthopaedics & Spine": ["Knee replacement estimate", "Back pain consultation", "Sports injury", "Hip replacement"],
    Oncology: ["Second opinion", "Radiation therapy", "Screening package", "Chemotherapy day care"],
    Neurosciences: ["Stroke rehabilitation", "Headache clinic", "Spine surgery opinion", "Epilepsy review"],
    "Gastro, HPB & Liver": ["Liver clinic", "Endoscopy appointment", "Gallstone surgery", "Fatty liver package"],
    "Nephrology & Urology": ["Kidney stone treatment", "Dialysis enquiry", "Prostate check", "Kidney function review"],
    "Endocrinology & Metabolic": ["Diabetes review", "Thyroid consultation", "Metabolic clinic enrolment", "Weight management"],
    Pulmonology: ["Sleep study", "Asthma review", "Persistent cough"],
    "Obstetrics & Gynaecology": ["Maternity package", "Fertility consultation", "Gynaecology check-up"],
    "Paediatrics & Neonatology": ["Vaccination", "Paediatric consultation"],
    ENT: ["Hearing test", "Sinus surgery"],
    "General Medicine": ["Fever clinic", "Physician consultation"],
    "General Surgery": ["Hernia surgery estimate", "Day-care surgery"],
    "Emergency & Trauma": ["Ambulance transfer"],
    "Health Checks": ["Executive health check", "Senior citizen package", "Pre-employment check"],
  };
  const revenueBand: Record<string, [number, number]> = {
    "Cardiology & CTVS": [140, 520], "Orthopaedics & Spine": [160, 480], Oncology: [120, 650], Neurosciences: [150, 600], "Gastro, HPB & Liver": [90, 700],
    "Nephrology & Urology": [70, 380], "General Surgery": [60, 220], "Obstetrics & Gynaecology": [70, 190],
  };
  const lostReasons = [["NOT_INTERESTED", 4], ["PRICE", 3], ["CHOSE_OTHER_HOSPITAL", 3], ["DISTANCE", 2], ["NOT_REACHABLE", 3], ["DUPLICATE", 1], ["OTHER", 1]] as const;
  const digitalSpecWeights = [["Cardiology & CTVS", 6], ["Orthopaedics & Spine", 6], ["Health Checks", 5], ["Gastro, HPB & Liver", 4], ["Endocrinology & Metabolic", 4], ["Neurosciences", 3], ["Oncology", 3], ["Nephrology & Urology", 3], ["Obstetrics & Gynaecology", 2], ["Pulmonology", 2], ["General Medicine", 2], ["ENT", 1], ["Paediatrics & Neonatology", 1]] as const;

  /** A moment inside [from, to), biased towards working hours. */
  const momentIn = (from: Date, to: Date) => {
    const day = startOfDay(new Date(from.getTime() + rand() * (to.getTime() - from.getTime())));
    const at = new Date(day.getTime() + (8 + rand() * 12) * 3600_000);
    return at >= to ? new Date(to.getTime() - int(5, 600) * 60_000) : at < from ? new Date(from.getTime() + int(5, 600) * 60_000) : at;
  };

  type Profile = { connect: number; walkIn: number; admit: number; minutesToConnect: [number, number] };
  const profiles: Record<string, Profile> = {
    digital: { connect: 0.89, walkIn: 0.58, admit: 0.17, minutesToConnect: [8, 300] },
    referral: { connect: 0.98, walkIn: 0.86, admit: 0.46, minutesToConnect: [5, 90] },
    corporate: { connect: 0.95, walkIn: 0.72, admit: 0.16, minutesToConnect: [10, 240] },
    international: { connect: 0.93, walkIn: 0.42, admit: 0.74, minutesToConnect: [30, 900] },
    camp: { connect: 0.8, walkIn: 0.28, admit: 0.12, minutesToConnect: [60, 2000] },
  };

  const addEnquiry = (base: Omit<E, "ref" | "stage" | "name" | "mobile"> & { name?: string; mobile?: string }, profileKey: keyof typeof profiles) => {
    const profile = profiles[profileKey];
    const createdAt = base.createdAt;
    const ageHours = (now.getTime() - createdAt.getTime()) / 3600_000;
    const specialtyName = specialties.find((s) => s.id === base.specialtyId)?.name ?? "General Medicine";
    const e: E = { ...base, ref: "", stage: "NEW", name: base.name ?? personName(), mobile: base.mobile ?? fakeMobile(), interest: base.interest ?? pick(interests[specialtyName] ?? ["Consultation"]) };

    const connectedAt = new Date(createdAt.getTime() + int(...profile.minutesToConnect) * 60_000);
    const connected = chance(profile.connect) && connectedAt < now;
    let stage: EnquiryStage = "NEW";
    if (!connected) {
      stage = ageHours > 72 ? "LOST" : "NEW";
      if (stage === "LOST") e.lostReason = "NOT_REACHABLE";
    } else {
      e.connectedAt = connectedAt;
      stage = "CONNECTED";
      const visitAt = new Date(connectedAt.getTime() + (0.5 + rand() * (profileKey === "international" ? 24 : 8)) * DAY_MS);
      if (chance(profile.walkIn)) {
        e.appointmentAt = visitAt;
        e.appointmentDoctor = `Consultant, ${specialtyName}`;
        if (visitAt < now) {
          stage = "WALKED_IN";
          e.walkedInAt = visitAt;
          const admitAt = new Date(visitAt.getTime() + rand() * 4 * DAY_MS);
          if (chance(profile.admit) && admitAt < now) {
            stage = "ADMITTED";
            e.admittedAt = admitAt;
            const [low, high] = revenueBand[specialtyName] ?? [40, 160];
            e.revenue = Math.round(int(low, high) * (profileKey === "international" ? 1.7 : 1)) * 1000;
          } else if (specialtyName === "Health Checks") {
            e.revenue = int(35, 120) * 100; // a health-check package
          } else if (chance(0.55)) {
            e.revenue = int(8, 45) * 100; // outpatient consultation and tests
          }
        } else {
          stage = "APPOINTMENT";
        }
      } else if (ageHours > 24 * 14 ? chance(0.9) : ageHours > 24 * 4 ? chance(0.5) : false) {
        stage = "LOST";
        e.lostReason = weighted(lostReasons);
      }
    }
    e.stage = stage;
    const stamps = timestampsForStage(stage, { connectedAt: e.connectedAt ?? null, walkedInAt: e.walkedInAt ?? null, admittedAt: e.admittedAt ?? null, closedAt: null }, new Date(Math.min(now.getTime(), createdAt.getTime() + 15 * DAY_MS)));
    e.closedAt = stage === "ADMITTED" ? e.admittedAt : stamps.closedAt;

    if (e.walkedInAt) {
      const patientId = randomUUID();
      patients.push({
        id: patientId, name: e.name, mobile: e.mobile, mrn: `LS${String(2400000 + patients.length)}`, city: e.city, country: e.country ?? "India",
        gender: pick(["Female", "Male"]), yearOfBirth: int(1945, 2004), consentMarketing: chance(0.7), consentAt: chance(0.7) ? e.walkedInAt : null,
        preferredChannel: pick(["WhatsApp", "Phone", "SMS"]), createdAt: e.walkedInAt,
      });
      e.patientId = patientId;
      if (e.referrerId || (e.accountId && ["CORPORATE", "INSURANCE", "FACILITATOR"].includes(e.source))) {
        const daysSince = (now.getTime() - (e.admittedAt ?? e.walkedInAt).getTime()) / DAY_MS;
        if (chance(daysSince > 10 ? 0.975 : daysSince > 3 ? 0.7 : 0.15)) e.feedbackSentAt = new Date((e.admittedAt ?? e.walkedInAt).getTime() + (1 + rand() * 3) * DAY_MS);
        if (e.feedbackSentAt && e.feedbackSentAt > now) e.feedbackSentAt = null;
        if (e.feedbackSentAt) {
          e.referrerNote = e.admittedAt
            ? pick(["Admitted under the consultant team; procedure went well and the patient was discharged in stable condition. Review with you in two weeks.", "Admitted for evaluation and treated; discharged with medication. Discharge summary sent to your clinic.", "Procedure completed without complications. Follow-up at our OPD in ten days, then back to your care."])
            : pick(["Seen in OPD; investigations done and medication started. No admission needed. Please review in four weeks.", "Consultation completed; advised conservative management and a repeat test in a month.", "Seen by the consultant; reports shared with the patient. Will return if symptoms persist."]);
        }
      }
    }
    enquiries.push(e);
    return e;
  };

  const intlCountries = [["Maldives", 5, "Malé"], ["Oman", 4, "Muscat"], ["United Arab Emirates", 2, "Dubai"], ["Kenya", 1, "Nairobi"], ["Bangladesh", 1, "Dhaka"]] as const;
  for (let offset = -5; offset <= 0; offset++) {
    const from = startOfMonth(now, offset);
    const to = new Date(Math.min(startOfMonth(now, offset + 1).getTime(), now.getTime()));
    const share = (to.getTime() - from.getTime()) / (startOfMonth(now, offset + 1).getTime() - from.getTime());
    const live = campaigns.filter((c) => c._def.digital && c._def.stream !== "International" && c.goLiveDate <= to && (c.endDate ?? to) >= from);

    // Direct-to-patient: digital, calls, walk-ins
    const digitalCount = Math.round((330 + (offset + 5) * 22 + int(-15, 15)) * share);
    for (let i = 0; i < digitalCount; i++) {
      const source = weighted([["GOOGLE_ADS", 22], ["META_ADS", 20], ["WEBSITE", 17], ["WHATSAPP", 15], ["CALL_CENTRE", 14], ["WALK_IN", 5], ["AGGREGATOR", 4], ["OTHER", 3]] as const);
      const fromAd = source === "GOOGLE_ADS" || source === "META_ADS";
      const campaign = fromAd || chance(0.45) ? weighted(live.map((c) => [c, c.targetEnquiries ?? 40] as const)) : null;
      const specialtyId = campaign?.specialtyId ?? spec(weighted(digitalSpecWeights)).id;
      const territory = weighted(domesticTerritories.map((t, index) => [t, [10, 4, 2, 4, 3, 2, 1, 1, 1][index]] as const));
      addEnquiry({ createdAt: momentIn(from, to), vertical: "BRAND", source, campaignId: campaign?.id ?? null, specialtyId, city: pick(townsOf(territory.id)), ownerId: pick(desk).id }, "digital");
    }

    // Referrals: each doctor at their own rate
    for (const doctor of doctors) {
      const rate = doctorRate.get(doctor.id!)! * share * (0.75 + rand() * 0.5) * (1 + (offset + 5) * 0.02);
      const count = Math.floor(rate) + (chance(rate - Math.floor(rate)) ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const sameSpecialty = chance(0.35);
        const specialtyId = sameSpecialty && doctor.specialtyId ? doctor.specialtyId : spec(weighted([["Cardiology & CTVS", 5], ["Neurosciences", 4], ["Gastro, HPB & Liver", 4], ["Nephrology & Urology", 3], ["Oncology", 3], ["Orthopaedics & Spine", 4], ["General Surgery", 2], ["Emergency & Trauma", 1]] as const)).id;
        addEnquiry({ createdAt: momentIn(from, to), vertical: "REFERRAL", source: "DOCTOR_REFERRAL", referrerId: doctor.id!, accountId: doctor.accountId ?? null, specialtyId, city: doctor.city, ownerId: doctor.ownerId }, "referral");
      }
    }

    // Corporate and insurance
    for (let i = 0; i < Math.round(int(34, 48) * share); i++) {
      const insurance = chance(0.3);
      const accountId = insurance ? pick(payerAccountIds) : pick(corporateAccountIds);
      const specialtyId = insurance ? spec(weighted(digitalSpecWeights)).id : spec(chance(0.6) ? "Health Checks" : weighted(digitalSpecWeights)).id;
      addEnquiry({ createdAt: momentIn(from, to), vertical: "CORPORATE", source: insurance ? "INSURANCE" : "CORPORATE", accountId, specialtyId, city: "Kochi", ownerId: accountById.get(accountId)!.ownerId }, "corporate");
    }

    // International
    const intlCampaign = campaigns.find((c) => c._def.stream === "International" && c._def.monthOffset === offset);
    for (let i = 0; i < Math.round(int(30, 42) * share); i++) {
      const [country, , city] = weighted(intlCountries.map((c) => [c, c[1]] as const));
      const viaFacilitator = chance(0.55);
      const matching = intlAccountIds.filter((id) => accountById.get(id)!.country === country && accountById.get(id)!.type === "MVT_FACILITATOR");
      const accountId = viaFacilitator && matching.length ? pick(matching) : null;
      const specialtyId = spec(weighted([["Oncology", 4], ["Orthopaedics & Spine", 4], ["Cardiology & CTVS", 3], ["Neurosciences", 3], ["Gastro, HPB & Liver", 3], ["Nephrology & Urology", 2], ["Obstetrics & Gynaecology", 1]] as const)).id;
      addEnquiry({ createdAt: momentIn(from, to), vertical: "INTERNATIONAL", source: accountId ? "FACILITATOR" : pick(["WHATSAPP", "WEBSITE", "META_ADS"] as const), accountId, campaignId: accountId ? null : (intlCampaign?.id ?? null), specialtyId, city, country, ownerId: pick(intlTeam).id }, "international");
    }
  }

  // People met at camps who asked to be called
  const campAttendees = attendees.filter((a) => a.name);
  for (const attendee of campAttendees) {
    if (!chance(0.45)) continue;
    const event = events.find((ev) => ev.id === attendee.eventId)!;
    const e = addEnquiry({ createdAt: new Date(event.date.getTime() + int(2, 30) * 3600_000), vertical: "COMMUNITY", source: "CAMP", eventId: event.id!, campaignId: event.campaignId ?? null, accountId: event.accountId ?? null, specialtyId: event.specialtyId ?? spec("General Medicine").id, city: event.city, ownerId: community.id, name: attendee.name!, mobile: attendee.mobile! }, "camp");
    (attendee as { _enquiry?: E })._enquiry = e;
  }

  // A fresh, unanswered queue for the enquiry desk — including two past their response target.
  const liveNow = campaigns.filter((c) => c._def.digital && c._def.stream !== "International" && c.status === "LIVE");
  for (const minutesAgo of [6, 14, 22, 37, 48, 65, 95, 140, 185, 260]) {
    const campaign = pick(liveNow);
    enquiries.push({
      ref: "", stage: "NEW", name: personName(), mobile: fakeMobile(), createdAt: new Date(now.getTime() - minutesAgo * 60_000), vertical: "BRAND",
      source: pick(["GOOGLE_ADS", "META_ADS", "WEBSITE", "WHATSAPP"] as const), campaignId: campaign.id, specialtyId: campaign.specialtyId ?? spec("Health Checks").id,
      interest: pick(interests[specialties.find((s) => s.id === campaign.specialtyId)?.name ?? "Health Checks"]), city: pick(TERRITORIES[0].towns), ownerId: minutesAgo < 40 ? null : pick(desk).id,
    });
  }
  for (const hoursAgo of [3, 9, 15]) {
    enquiries.push({ ref: "", stage: "NEW", name: personName(), mobile: `+960${int(7000000, 7999999)}`, createdAt: new Date(now.getTime() - hoursAgo * 3600_000), vertical: "INTERNATIONAL", source: "WHATSAPP", specialtyId: spec("Orthopaedics & Spine").id, interest: "Knee replacement estimate", city: "Malé", country: "Maldives", ownerId: intlTeam[0].id });
  }

  enquiries.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  enquiries.forEach((e, index) => {
    const p = istParts(e.createdAt);
    e.id = randomUUID();
    e.ref = enquiryRef(p.year, p.month, index + 1);
    e.updatedAt = e.admittedAt ?? e.walkedInAt ?? e.connectedAt ?? e.createdAt;
  });
  for (const attendee of attendees) {
    const linked = (attendee as { _enquiry?: E })._enquiry;
    attendee.enquiryId = linked?.id ?? null;
    delete (attendee as { _enquiry?: E })._enquiry;
  }
  const chunks = <T,>(items: T[], size = 1000) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
  for (const part of chunks(patients)) await prisma.patient.createMany({ data: part });
  for (const part of chunks(enquiries)) await prisma.enquiry.createMany({ data: part as Prisma.EnquiryCreateManyInput[] });
  await prisma.$executeRawUnsafe(`SELECT setval('enquiry_ref_seq', ${enquiries.length})`);
  await prisma.eventAttendee.createMany({ data: attendees });

  /* Tie-ups and agreements */
  const opportunities: Dated<Prisma.OpportunityCreateManyInput, "createdAt">[] = [];
  const agreements: Prisma.AgreementCreateManyInput[] = [];
  const openStages = ["IDENTIFIED", "MEETING", "REQUIREMENT", "COSTING", "QUOTE_SUBMITTED"] as const;
  const addOpp = (accountId: string, name: string, type: Prisma.OpportunityCreateManyInput["type"], stage: Prisma.OpportunityCreateManyInput["stage"], value: number, ageDays: number) => {
    const id = randomUUID();
    const createdAt = new Date(now.getTime() - ageDays * DAY_MS);
    const closed = stage === "WON" || stage === "LOST";
    opportunities.push({
      id, accountId, name, type, stage, expectedValue: value, ownerId: accountById.get(accountId)!.ownerId, createdAt,
      expectedClose: closed ? null : new Date(now.getTime() + int(-10, 75) * DAY_MS),
      closedAt: closed ? new Date(createdAt.getTime() + int(20, 70) * DAY_MS) : null,
      lostReason: stage === "LOST" ? pick(["Went with a competitor's package", "Budget not approved this year", "Decision postponed"]) : null,
    });
    return id;
  };
  const addAgreement = (accountId: string, title: string, type: Prisma.AgreementCreateManyInput["type"], endInDays: number, termYears = 1, extra: Partial<Prisma.AgreementCreateManyInput> = {}) => {
    const id = randomUUID();
    const endDate = startOfDay(now, endInDays);
    agreements.push({
      id, accountId, title, type, startDate: new Date(endDate.getTime() - termYears * 365 * DAY_MS), createdAt: new Date(endDate.getTime() - termYears * 365 * DAY_MS), endDate, ownerId: accountById.get(accountId)!.ownerId,
      terms: pick(["Cashless credit facility; 30-day credit period.", "10% discount on OP consultations and investigations; annual health-check rates as per schedule.", "Agreed package rates as per annexure; bills submitted within 48 hours of discharge.", "Referral fee as per schedule; estimates within 12 hours of query."]),
      documentRef: `AGR/${istParts(endDate).year - termYears}/${String(agreements.length + 1).padStart(3, "0")}`, status: "ACTIVE", ...extra,
    });
    return id;
  };
  corporateAccountIds.forEach((accountId, i) => {
    const account = accountById.get(accountId)!;
    if (account.status === "ACTIVE" && i % 3 !== 2) {
      const oppId = addOpp(accountId, `${account.name} – corporate tie-up`, "CORPORATE_TIEUP", "WON", int(8, 40) * 100_000, int(200, 500));
      addAgreement(accountId, `${account.name} – corporate MoU`, "MOU", [18, 44, 95, 160, 240, 310, -12, 55, 130, 200, 280, 330, 75, 35][i % 14], 1, { opportunityId: oppId });
    }
    if (i % 2 === 0) addOpp(accountId, `${account.name} – annual health checks`, "HEALTH_CHECK", openStages[i % 5], Math.round(((account.employeeCount ?? 300) * 2200) / 1000) * 1000, int(8, 70));
    if (account.status === "PROSPECT") addOpp(accountId, `${account.name} – corporate tie-up`, "CORPORATE_TIEUP", openStages[(i + 1) % 5], int(6, 30) * 100_000, int(5, 60));
  });
  payerAccountIds.forEach((accountId, i) => {
    const account = accountById.get(accountId)!;
    addAgreement(accountId, `${account.name} – empanelment`, account.type === "GOVT_SCHEME" ? "EMPANELMENT" : "RATE_CONTRACT", [28, 210, 400, -30, 120, 52, 300, 180, 90, 365][i], 2);
  });
  addOpp(payerAccountIds[2], "Sahyadri Assurance – rate revision", "INSURANCE_EMPANELMENT", "COSTING", 4_500_000, 30);
  addOpp(payerAccountIds[5], "HealthPath TPA – cashless network inclusion", "INSURANCE_EMPANELMENT", "QUOTE_SUBMITTED", 3_000_000, 44);
  intlAccountIds.forEach((accountId, i) => {
    const account = accountById.get(accountId)!;
    if (account.status === "ACTIVE" && i !== 9) addAgreement(accountId, `${account.name} – facilitator agreement`, "FACILITATOR_AGREEMENT", [140, 48, 260, 15, 330, 0, 190, 220, 80][i], 1);
    if (i === 5 || i === 9) addOpp(accountId, `${account.name} – partnership`, "MVT_PARTNERSHIP", i === 5 ? "MEETING" : "REQUIREMENT", int(20, 60) * 100_000, int(10, 50));
  });
  referralAccountIds.slice(0, 7).forEach((accountId, i) => {
    const account = accountById.get(accountId)!;
    addOpp(accountId, `${account.name} – clinic tie-up`, "CLINIC_TIEUP", (["WON", "MEETING", "IDENTIFIED", "LOST", "REQUIREMENT", "WON", "QUOTE_SUBMITTED"] as const)[i], int(3, 15) * 100_000, int(15, 200));
  });
  communityAccountIds.slice(0, 3).forEach((accountId, i) => {
    addOpp(accountId, `${accountById.get(accountId)!.name} – family health programme`, "COMMUNITY_PROGRAMME", (["MEETING", "IDENTIFIED", "LOST"] as const)[i], int(1, 4) * 100_000, int(10, 90));
  });
  // One renewal chain and one draft, so those states can be seen.
  const renewedAccount = corporateAccountIds[1];
  const next = addAgreement(renewedAccount, `${accountById.get(renewedAccount)!.name} – corporate MoU (renewal)`, "MOU", 340, 1);
  addAgreement(renewedAccount, `${accountById.get(renewedAccount)!.name} – corporate MoU`, "MOU", -25, 1, { renewedById: next });
  addAgreement(corporateAccountIds[5], `${accountById.get(corporateAccountIds[5])!.name} – health-check rate contract`, "RATE_CONTRACT", 365, 1, { status: "DRAFT" });
  await prisma.opportunity.createMany({ data: opportunities });
  // Renewals point at a later agreement, so those are inserted first.
  await prisma.agreement.createMany({ data: agreements.filter((a) => !a.renewedById) });
  await prisma.agreement.createMany({ data: agreements.filter((a) => a.renewedById) });

  /* Activities */
  const activities: Prisma.ActivityCreateManyInput[] = [];
  const visitNotes = [
    "Shared the new clinic timings and the consultant roster.", "Discussed two recent referrals; doctor asked for discharge summaries by WhatsApp.",
    "Doctor was in OPD; left the speciality brochure with the receptionist and will revisit.", "Invited to next month's CME; confirmed attendance.",
    "Raised a concern about bed availability for emergency transfers; escalated to the duty manager.", "Requested direct line for cardiology emergencies; shared the number.",
    "Positive feedback on the last patient's outcome.", "Asked about insurance acceptance for a patient; connected with the insurance desk.",
  ];
  const lastVisit = new Map<string, Date>();
  for (const exec of refExecs) {
    const mine = doctors.filter((d) => d.ownerId === exec.id);
    if (mine.length === 0) continue;
    const weights = mine.map((d) => [d, 1 + Math.min(12, doctorRate.get(d.id!)!)] as const);
    const diligence = 0.78 + rand() * 0.3;
    // A quarter of each executive's doctors have slipped: no visit in the last six weeks.
    const byRate = [...mine].sort((x, y) => doctorRate.get(y.id!)! - doctorRate.get(x.id!)!);
    const neglected = new Set(byRate.filter((_, index) => index % 4 === 2).map((d) => d.id!));
    for (let offset = -3; offset <= 0; offset++) {
      const from = startOfMonth(now, offset);
      const to = new Date(Math.min(startOfMonth(now, offset + 1).getTime(), now.getTime()));
      const share = (to.getTime() - from.getTime()) / (startOfMonth(now, offset + 1).getTime() - from.getTime());
      for (let i = 0; i < Math.round(118 * diligence * share); i++) {
        const doctor = weighted(weights);
        const at = momentIn(from, to);
        if (neglected.has(doctor.id!) && now.getTime() - at.getTime() < 42 * DAY_MS) continue;
        activities.push({ type: "VISIT", status: "DONE", subject: `Visit – ${doctor.name}`, notes: pick(visitNotes), placeWorked: doctor.city, completedAt: at, createdAt: at, ownerId: exec.id, contactId: doctor.id!, accountId: doctor.accountId ?? null });
        if (!lastVisit.has(doctor.id!) || lastVisit.get(doctor.id!)! < at) lastVisit.set(doctor.id!, at);
      }
    }
    for (let i = 0; i < int(5, 8); i++) {
      const doctor = weighted(weights);
      const dueAt = new Date(startOfDay(now, int(-3, 6)).getTime() + int(9, 17) * 3600_000);
      const isVisit = chance(0.7);
      activities.push({ type: isVisit ? "VISIT" : "TASK", status: "PLANNED", subject: isVisit ? `Visit – ${doctor.name}` : `Send discharge summary to ${doctor.name}`, dueAt, placeWorked: isVisit ? doctor.city : null, ownerId: exec.id, contactId: doctor.id!, accountId: doctor.accountId ?? null });
    }
  }
  for (const opp of opportunities) {
    for (let i = 0; i < int(1, 3); i++) {
      const at = new Date(opp.createdAt!.getTime() + int(1, 30) * DAY_MS);
      if (at > now) continue;
      activities.push({ type: pick(["MEETING", "CALL", "EMAIL"] as const), status: "DONE", subject: pick(["Introductory meeting", "Shared proposal and package rates", "Follow-up on approvals", "Requirement discussion with HR"]), completedAt: at, createdAt: at, ownerId: opp.ownerId!, accountId: opp.accountId, opportunityId: opp.id! });
    }
    if (opp.stage !== "WON" && opp.stage !== "LOST") {
      activities.push({ type: "TASK", status: "PLANNED", subject: pick(["Follow up on the quote", "Send revised package rates", "Schedule meeting with decision maker"]), dueAt: new Date(startOfDay(now, int(-2, 9)).getTime() + 11 * 3600_000), ownerId: opp.ownerId!, accountId: opp.accountId, opportunityId: opp.id! });
    }
  }
  const callNotes = ["Explained the package and shared the brochure on WhatsApp.", "Booked a consultation; patient prefers a morning slot.", "Asked to call back after discussing with family.", "Shared the estimate; comparing with another hospital.", "Confirmed the appointment and directions."];
  for (const e of enquiries) {
    if (!e.connectedAt || !e.ownerId) continue;
    const recent = now.getTime() - e.createdAt.getTime() < 45 * DAY_MS;
    if (!recent && !chance(0.12)) continue;
    activities.push({ type: e.source === "WHATSAPP" ? "WHATSAPP" : "CALL", status: "DONE", subject: "First response", notes: pick(callNotes), completedAt: e.connectedAt, createdAt: e.connectedAt, ownerId: e.ownerId, enquiryId: e.id!, patientId: e.patientId ?? null });
    if (e.stage === "CONNECTED" && now.getTime() - e.createdAt.getTime() < 12 * DAY_MS && chance(0.6)) {
      activities.push({ type: "TASK", status: "PLANNED", subject: `Call back ${e.name}`, dueAt: new Date(startOfDay(now, int(-2, 3)).getTime() + int(10, 16) * 3600_000), ownerId: e.ownerId, enquiryId: e.id! });
    }
  }
  for (const ev of events) {
    if (ev.status === "PLANNED" && ev.ownerId) {
      activities.push({ type: "TASK", status: "PLANNED", subject: `Confirm venue and speakers – ${ev.name}`, dueAt: new Date(ev.date.getTime() - 7 * DAY_MS), ownerId: ev.ownerId, accountId: ev.accountId ?? null });
    }
  }
  for (const part of chunks(activities)) await prisma.activity.createMany({ data: part });
  for (const [contactId, at] of lastVisit) await prisma.contact.update({ where: { id: contactId }, data: { lastVisitedAt: at } });

  /* Targets: set a little above what the demo achieves, so the dashboards have something to say */
  const targets: Prisma.TargetCreateManyInput[] = [];
  const monthOf = (d: Date) => startOfMonth(d).getTime();
  const fullMonths = [-5, -4, -3, -2, -1].map((o) => startOfMonth(now, o).getTime());
  const avg = (values: number[]) => values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);
  const perMonth = (filter: (e: E) => boolean, at: (e: E) => Date | null | undefined = (e) => e.createdAt) =>
    avg(fullMonths.map((m) => enquiries.filter((e) => filter(e) && at(e) && monthOf(at(e)!) === m).length));
  const base = {
    ENQUIRIES: perMonth(() => true),
    WALK_INS: perMonth((e) => Boolean(e.walkedInAt), (e) => e.walkedInAt as Date),
    ADMISSIONS: perMonth((e) => Boolean(e.admittedAt), (e) => e.admittedAt as Date),
    INTERNATIONAL_ADMISSIONS: perMonth((e) => Boolean(e.admittedAt) && e.vertical === "INTERNATIONAL", (e) => e.admittedAt as Date),
  };
  const verticals = ["REFERRAL", "CORPORATE", "INTERNATIONAL", "COMMUNITY", "BRAND"] as const;
  const revenueBase = Object.fromEntries(
    verticals.map((v) => [v, avg(fullMonths.map((m) => enquiries.filter((e) => e.vertical === v && e.revenue && monthOf((e.admittedAt ?? e.walkedInAt)!) === m).reduce((s, e) => s + (e.revenue ?? 0), 0)))]),
  );
  for (let offset = -6; offset <= 2; offset++) {
    const month = startOfMonth(now, offset);
    const growth = 1.06 + (offset + 6) * 0.012;
    const round = (n: number, to: number) => Math.max(to, Math.round((n * growth) / to) * to);
    targets.push(
      { month, metric: "ENQUIRIES", value: round(base.ENQUIRIES, 10) },
      { month, metric: "WALK_INS", value: round(base.WALK_INS, 10) },
      { month, metric: "ADMISSIONS", value: round(base.ADMISSIONS, 5) },
      { month, metric: "INTERNATIONAL_ADMISSIONS", value: round(base.INTERNATIONAL_ADMISSIONS, 1) },
      { month, metric: "DOCTOR_VISITS", value: refExecs.length * 120 },
      { month, metric: "CMES", value: 1 },
      { month, metric: "CAMPS", value: 2 },
      { month, metric: "NEW_TIEUPS", value: 3 },
      { month, metric: "MARKETING_SPEND", value: 4_500_000 },
      ...verticals.map((vertical) => ({ month, metric: "REVENUE" as const, vertical, value: round(revenueBase[vertical], 100_000) })),
    );
  }
  await prisma.target.createMany({ data: targets });

  /* Patient feedback: asked of a share of those who visited; most answer, a few are unhappy */
  const feedback: Prisma.FeedbackCreateManyInput[] = [];
  const praise = ["The doctor explained everything patiently.", "Very quick registration and a clean ward.", "Nurses were kind and attentive.", "Good experience overall; the coordinator kept us informed.", "Treatment went well and the staff were courteous."];
  const mixed = ["Treatment was good but the waiting time was long.", "Billing took longer than expected.", "Good doctor, but parking was difficult.", "Appointment started forty minutes late."];
  const complaints = ["Waited over two hours past the appointment time.", "Nobody explained the estimate clearly and the final bill was higher.", "Discharge took most of the day.", "Called three times for the report and got no answer.", "The cashless approval was delayed and no one updated us."];
  for (const e of enquiries) {
    if (!e.walkedInAt || !e.patientId || !chance(e.admittedAt ? 0.55 : 0.22)) continue;
    const askedAt = new Date((e.admittedAt ?? e.walkedInAt).getTime() + (0.5 + rand() * 3) * DAY_MS);
    if (askedAt > now) continue;
    const answeredAt = new Date(askedAt.getTime() + rand() * 3 * DAY_MS);
    const answered = chance(0.68) && answeredAt < now;
    const band = weighted([["promoter", 60], ["passive", 24], ["detractor", 16]] as const);
    const score = band === "promoter" ? int(9, 10) : band === "passive" ? int(7, 8) : int(1, 6);
    const followedUp = answered && band === "detractor" && chance(now.getTime() - answeredAt.getTime() > 10 * DAY_MS ? 0.9 : 0.35);
    feedback.push({
      token: randomUUID().replace(/-/g, ""), touchpoint: e.admittedAt ? "Discharge" : specialties.find((s) => s.id === e.specialtyId)?.name === "Health Checks" ? "Health check" : "Outpatient visit",
      patientId: e.patientId, enquiryId: e.id!, specialtyId: e.specialtyId ?? null, createdAt: askedAt, createdById: pick(desk).id,
      score: answered ? score : null, submittedAt: answered ? answeredAt : null,
      comment: answered && chance(0.7) ? pick(band === "promoter" ? praise : band === "passive" ? mixed : complaints) : null,
      mayContact: answered && band === "detractor" && chance(0.7),
      followedUpAt: followedUp ? new Date(answeredAt.getTime() + (1 + rand() * 2) * DAY_MS) : null,
      followUpNote: followedUp ? pick(["Called and apologised; explained the delay and offered a priority slot for the review visit.", "Spoke to the family; billing query resolved with the finance desk.", "Reports sent by WhatsApp; patient satisfied."]) : null,
    });
  }
  for (const part of chunks(feedback)) await prisma.feedback.createMany({ data: part });
  await prisma.segment.createMany({
    data: [
      { name: "Cardiac review reminder", purpose: "Patients seen in cardiology in the last six months: invite for a follow-up check.", filters: { specialty: spec("Cardiology & CTVS").id, outcome: "visited", within: "180" }, ownerId: marketingTeam[0].id },
      { name: "Health-check renewals", purpose: "People who had a health check in the last year.", filters: { specialty: spec("Health Checks").id, outcome: "visited", within: "365" }, ownerId: marketingTeam[1].id },
      { name: "International patients", purpose: "Post-treatment follow-up and festival greetings.", filters: { abroad: "yes", outcome: "admitted" }, ownerId: intlTeam[1].id },
    ],
  });

  await prisma.setting.upsert({ where: { key: "demoData" }, create: { key: "demoData", value: true }, update: { value: true } });
  console.log(
    `Demo data: ${users.length} users, ${accounts.length} accounts, ${contacts.length} contacts, ${enquiries.length} enquiries, ${patients.length} patients, ` +
      `${activities.length} activities, ${campaigns.length} campaigns, ${events.length} events, ${opportunities.length} tie-ups, ${agreements.length} agreements, ${feedback.length} feedback requests.`,
  );
}

async function main() {
  await seedReference();
  if (process.env.SEED_DEMO === "1") {
    if (process.env.NODE_ENV === "production" && process.env.SEED_DEMO_ALLOW_PRODUCTION !== "1") {
      throw new Error("Refusing to load demo data with NODE_ENV=production.");
    }
    await seedDemo();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
