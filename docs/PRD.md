# Lakeshore CRM — product requirements (MVP)

A CRM for the Business Development and Marketing teams of VPS Lakeshore Hospital, Kochi.
It takes the parts of Salesforce Health Cloud that a hospital growth team uses, and shapes
them around how Lakeshore's teams already work.

- **Status:** MVP built, running and tested; see [README](../README.md) to run it.
- **Users:** Business Development (referral, corporate & insurance, international, community),
  Marketing & Corporate Communications, the enquiry desk, and hospital leadership.
- **Not a clinical system.** No diagnoses, results or notes are stored. The HIS stays the
  system of record for patients, appointments and billing.

## 1. How the requirements were gathered

| Source | What it told us |
| --- | --- |
| Salesforce Health Cloud (provider edition) documentation and product pages | The reference feature set: lead-to-patient conversion, Patient 360 and timeline, provider relationship management, referral management, accounts / contacts / opportunities, campaigns, activities, reports and dashboards. |
| The Business Development department's policy and procedure manual | The department's verticals, roles, standard operating procedures, the referral-doctor classification, the daily field report, the quality indicators and the contents of the monthly MIS. |
| The current marketing and communications plan | How marketing plans and measures work: an activity plan by stream and budget head, and a monthly scorecard built on enquiries → connected → walk-ins → procedures. |
| The hospital's SaaS technology roadmap | The intended CRM scope (referring doctors, corporate tie-ups, insurance empanelments, patient acquisition pipelines, follow-up workflows) and why Health Cloud itself was priced out. |
| The existing Lakeshore One, LS Desk, Metabolic Clinic and referral-loop applications | The house technology stack, the Lakeshore 2.0 design system, and the integration rule: the HIS owns patient identity; other systems match before they create. |

Figures, names and client lists from the internal documents are deliberately **not** reproduced
here or anywhere in this repository. All data shipped with the app is fictional.

## 2. The problem

Growth work at the hospital runs on spreadsheets, registers and personal phones:

1. **Enquiries leak.** They arrive from the website, WhatsApp, calls, ads, camps and referrers,
   and there is no single list showing who has been called back, who booked and who came.
2. **Referral relationships live in people's heads.** Which doctors refer, how often, when they
   were last met and whether they heard back about their patient is rebuilt by hand each month.
3. **Tie-ups and their agreements are tracked in files.** Renewal dates are easy to miss.
4. **Marketing cannot see what worked.** Spend is planned per activity, but enquiries, walk-ins
   and admissions are not tied back to the activity that produced them.
5. **The monthly MIS is assembled manually** from the above.

## 3. Users and what they need

| Person | Works on | Needs from the CRM |
| --- | --- | --- |
| Head of Business Development | All verticals | One view of targets against achievement, new tie-ups, footfall trends and team activity; the monthly MIS without assembling it. |
| Referral manager and zonal executives | Referring doctors, clinics, nursing homes, hospitals | A territory-wise doctor list with class, last visit and referral trend; a two-tap way to log a visit from the field; a list of referrers who are owed feedback. |
| Corporate & insurance manager and executives | Corporates, PSUs, banks, institutions, insurers, TPAs, government schemes | A pipeline from identified prospect to signed agreement; a register of agreements with renewal alerts. |
| International business manager and executives | Facilitators, overseas partners, international patients | International enquiries with a response-time clock; partner accounts and their agreements. |
| Community health executive | Associations, residential groups, schools | Camps, talks and training sessions with attendance and the enquiries they produced. |
| Marketing & communications manager and executives | Campaigns, events, content, spend | The activity plan with budget against actual; a scorecard of enquiries, connection rate, walk-ins, admissions and cost per enquiry, per activity. |
| Enquiry desk | Inbound enquiries | A work queue: new and unanswered first, one screen to call, note the outcome, book and move on. |
| CEO / COO | — | Read-only dashboards. |

## 4. Health Cloud → Lakeshore CRM

| Health Cloud capability | In the MVP as | Notes |
| --- | --- | --- |
| Lead, and Convert Lead to Patient | **Enquiries** | One pipeline: New → Connected → Appointment → Walked in → Admitted, or Lost with a reason. Matching to an existing patient by mobile number before creating one. |
| Patient 360, person accounts, timeline | **Patients** | Demographics, consent and a timeline of enquiries and interactions. No clinical data. |
| Provider relationship management, provider search | **Referral doctors** | Doctors with speciality, territory, owner, class, last visit and referral trend. |
| Referral management | **Referrals** | Every referred patient with status, and a "feedback sent to referrer" step that closes the loop. |
| Accounts and contacts | **Accounts** | Clinics, hospitals, corporates, PSUs, insurers, TPAs, schemes, facilitators, associations — with their key people. |
| Opportunities and Path | **Tie-ups** | A board and list of tie-up opportunities, staged as in the corporate relations SOP. |
| Contracts | **Agreements** | MoUs, empanelments and rate contracts with start, end and renewal status. |
| Activities, tasks, visits | **Visits & tasks** | Field visits (the daily report), calls, meetings and follow-up tasks, all tied to the record they concern. |
| Campaigns and campaign influence | **Campaigns** | The activity plan: stream, budget head, department, KPI, budget, actual, status — and the funnel each activity produced. |
| — (custom objects in Salesforce) | **Events** | CMEs, camps, health talks, roadshows, with attendees. |
| Reports and dashboards, CRM Analytics | **Home** and **Reports** | Role-aware home page; monthly MIS; marketing scorecard; referral analysis; team activity. CSV export. |
| Profiles, roles, sharing, audit trail | **Roles and audit log** | Eight roles; every change is logged. |
| Web-to-Lead, APIs | **Enquiry intake API** | Website forms, the WhatsApp bot and the call centre post enquiries with an API key. |
| Consent management | **Consent on the patient** | Marketing consent, preferred channel and do-not-contact, for the DPDP Act 2023. |
| Segmentation (Data Cloud, Marketing Cloud audiences) | **Outreach lists** | A list is a set of filters; consent and do-not-contact are applied to every list and cannot be switched off. |
| Surveys and patient satisfaction | **Feedback** | One-question survey by link, Net Promoter Score by month and speciality, and a call-back queue for low scores. |
| Data Loader, Data Import Wizard | **Import** | Doctor and account lists from CSV, checked row by row before anything is written. |
| Referral submission by providers (Experience Cloud portals) | **Referrer portal** | A referring doctor sends a patient in a few fields and follows what happened. |

**Deliberately left out:** care plans, care teams, assessments, clinical data model, utilisation
management, appointment scheduling (the HIS owns it), claims and receivables (finance owns
them), and sending messages from the CRM itself (see section 9).

## 5. Functional requirements

### 5.1 Enquiries

- Capture: name, mobile, place, vertical, source, speciality, what they asked about, campaign,
  event, referring doctor, account, owner.
- Each enquiry gets a reference number.
- Stages: **New → Connected → Appointment → Walked in → Admitted**; **Lost** with a reason
  (not reachable, not interested, price, chose another hospital, distance, duplicate, invalid).
- The time of each stage change is recorded, so connection rate, walk-in rate and response time
  can be reported.
- Response-time clock: an enquiry that is still New past its target time is flagged. The target
  is set separately for domestic and international enquiries.
- List with search, filters (stage, source, vertical, owner, speciality, period) and a board view.
- Detail page: stage path, details, interaction timeline, log a call or note, set a follow-up task.
- Link to a patient: match on mobile number first; create only if no match.
- On admission, the billed amount can be recorded so revenue is attributed to the source,
  campaign and referrer.

### 5.2 Patients

- Name, mobile, MRN (when known), place, consent to marketing, preferred channel, do-not-contact.
- Timeline of every enquiry and interaction.
- No clinical information.

### 5.3 Referral doctors and referrals

- Doctor record: name, qualification, speciality, clinic or hospital, territory, mobile,
  relationship owner.
- **Class** is worked out automatically from the average number of patients referred per month
  over a rolling window: A+, A, B, C or unclassified. Thresholds and window are settings.
- List shows class, referrals this month, average per month, last visit and days since.
  Filters: territory, class, owner, speciality, "not met in 30 days".
- Doctor page: referral trend, referred patients, visit history, upcoming tasks.
- **Referrals** list: every referred patient, current stage, and whether feedback has gone back
  to the referrer. "Feedback due" is a filter and a home-page count.

### 5.4 Accounts, tie-ups and agreements

- Account types: hospital, clinic, nursing home, diagnostic centre, corporate, PSU, bank,
  educational institution, government body, insurer, TPA, government scheme, medical-travel
  facilitator, international partner, association, ambulance network.
- Account page: details, key people, tie-up opportunities, agreements, interactions, and the
  enquiries and revenue attributed to it.
- **Tie-ups** follow the SOP: Identified → Meeting → Requirements → Costing & approvals →
  Quote submitted → Won / Lost. Expected annual value and expected close date.
- **Agreements**: type, start and end date, terms, document reference, owner. Status is derived:
  active, expiring (within the alert window), expired. Renewing creates the next agreement.

### 5.5 Visits and tasks

- Log a visit in a few taps on a phone: who was met, where, outcome, next step.
- The daily report is the list of the day's visits: place worked, class, doctor, speciality,
  location, contact, remark.
- Each executive sees their visits this month against the monthly target.
- Tasks: subject, due date, owner, linked record. Overdue tasks are highlighted.

### 5.6 Campaigns

- An activity has: name, stream, budget head, department, go-live and end dates, preparation
  start, execution detail, KPI, target enquiries and walk-ins, budget, actual spend, owner, status
  (proposed, approved, gated, live, completed, cancelled) and a result note.
- Streams and budget heads are settings, so the plan can be restructured without a release.
- Each activity has a short code. Enquiries arriving with that code are attributed to it.
- Per activity: enquiries, connected %, walk-in %, admissions, revenue, cost per enquiry and
  cost per walk-in.
- Plan view by month with budget against actual.

### 5.7 Events

- Types: CME, focus-group meet, medical camp, health talk, first-aid training, roadshow,
  conference, international OPD.
- Date, venue, territory, speciality, host account, linked campaign, expected and actual
  attendance, number screened, budget and spend.
- Attendees: referring doctors (for CMEs) or members of the public (for camps). An attendee can
  be turned into an enquiry.

### 5.8 Referrer portal

- A referring doctor is given access from their record: an access code is shown once, to pass on.
- The doctor signs in with their mobile number and the code, on a phone.
- They can refer a patient (name, mobile, speciality, what for, urgent or not) and see every
  patient they have referred: a plain-language status, the appointment date, and the note the
  hospital wrote for them.
- They never see billing, internal notes or anyone else's referrals. Switching access off signs
  them out at once.

### 5.9 Outreach lists

- Build a list from: what happened (visited, admitted, enquired but did not come), speciality,
  how recently, place, preferred channel, India or abroad.
- The screen shows how many match, how many can be contacted, and how many are left out for
  want of consent or because they asked not to be contacted.
- Save a list by name and purpose. Export it as CSV; each export is recorded.

### 5.10 Patient feedback

- From a patient or a visited enquiry, create a feedback link to send on the patient's channel.
- The patient answers one question (0 to 10) with an optional comment, and may agree to a call.
- The team sees Net Promoter Score for the last 90 days, the trend by month, the weakest
  specialities, and a queue of low scores not yet called back.

### 5.11 Import

- Doctors and accounts from CSV. Headers are matched by name or common alias, in any order.
- A check step lists the rows ready to import, the records already present, and the rows with
  problems — with line numbers and reasons — before anything is written.

### 5.12 Week ahead

- The next seven days of an executive's planned visits and tasks.
- Suggested additions: their own A+, A and B doctors not met in 30 days, most valuable first,
  and their accounts with no contact in 45 days. One tap adds a visit to the plan.

### 5.13 Reports

- **Monthly MIS:** target against achievement for revenue, enquiries, walk-ins, admissions; new
  tie-ups and agreements signed; footfall trend by vertical; quality indicators (doctors met per
  executive, CMEs, camps, international response time).
- **Marketing scorecard:** the scorecard metrics by month, target against actual.
- **Referral analysis:** class distribution, top referrers, territory performance, dormant referrers.
- **Team activity:** visits, calls and conversions by person.
- Every list exports to CSV.

### 5.14 Administration

- Users and roles. Monthly targets. Streams, budget heads, classification thresholds, alert
  windows. Import. API keys for enquiry intake. Audit log.

## 6. Roles

| Role | Can change | Can see |
| --- | --- | --- |
| Administrator | Everything, including users and settings | Everything |
| Leadership | Nothing | Everything |
| Head of BD | All BD and marketing records, targets | Everything |
| BD manager | Enquiries, network, tie-ups, agreements, events | Everything |
| BD executive | Enquiries, network, tie-ups, events | Everything except reports |
| Marketing manager | Enquiries, campaigns, events, targets | Everything |
| Marketing executive | Enquiries, campaigns, events | Everything except reports |
| Enquiry desk | Enquiries and patients | Everything except reports |

A referring doctor is not a CRM user: they have their own sign-in to the referrer portal and see
only their own referrals. Outreach lists can be saved and exported only by those who run
campaigns (marketing, and the Head of BD).

Records are visible across the team in the MVP; lists default to "mine". Restricting visibility
by vertical or territory is a later decision (see section 10).

## 7. Non-functional requirements

- **Privacy.** Personal data under the DPDP Act 2023. Consent is recorded per patient. No clinical
  data. Every sign-in and change is audited. Sessions are server-side and revocable.
- **Security.** Passwords hashed with scrypt; session cookie is httpOnly and SameSite; all
  mutations check the signed-in user's role on the server; API keys are stored hashed.
- **Mobile.** Field staff use phones: every screen works at 360px wide; visit logging is the
  priority flow.
- **Stack.** The same as the other Lakeshore applications: Next.js, React, Tailwind, Prisma,
  PostgreSQL, Docker.
- **Design.** Lakeshore 2.0: navy and logo blue on white, crimson as a sparing accent, DM Sans
  in light, regular and semibold.

## 8. Measures of success

- Share of enquiries with a first response inside the target time.
- Share of enquiries whose source and campaign are known.
- Share of referred patients whose referrer received feedback.
- Executives logging visits daily; visits per executive against target.
- No agreement lapsing without a renewal decision.
- Every patient who scores 6 or below called back within a week.
- The monthly MIS produced from the CRM, not assembled by hand.

## 9. After the MVP

| Next | Why it waits |
| --- | --- |
| HIS integration: patient matching, appointment and admission status, billed revenue | Needs the integration gateway; until then stage and revenue are entered by hand or imported. |
| WhatsApp, SMS and email from the CRM, with templates and journeys | Needs a business messaging provider and consent rules agreed first. Until then outreach lists and feedback links are exported or copied, and sent from the existing tools. |
| Single sign-on with the hospital's Google Workspace | Local accounts are enough for a pilot. |
| Visibility rules by vertical and territory | Depends on how the team wants to work after the pilot. |
| SMS one-time codes for the referrer portal | Access codes issued by the BD team are enough for a pilot; an SMS provider replaces them. |
| The ECHS referral desk | The separate ECHS referral prototype covers claim and scheme rules; decide whether it folds into this pipeline. |
| Receivables and ageing by payer | Finance data; out of BD's own tooling for now. |
| Imports for the existing doctor and client lists | One-off, once the data owners have cleaned them. |

## 10. Open questions for the teams

1. **Classification basis.** Should a doctor's class count patients *referred* or patients who
   *arrived*? The MVP counts referrals received, averaged over three months.
2. **Class boundaries.** The SOP's bands overlap at the edges. The MVP uses lower bounds only
   (A+ from 20, A from 10, B from 5, C from 1 a month); confirm.
3. **Ownership of digital enquiries.** Enquiry desk until booked, then nobody? Or does the
   speciality coordinator take over?
4. **Revenue attribution.** Is a campaign credited with the first admission only, or with the
   patient's revenue for a period afterwards?
5. **Who may see what.** Should referral executives see each other's doctors? Should corporate
   terms be hidden from non-corporate staff?
6. **Response-time targets** for domestic enquiries, by source.
