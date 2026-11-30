# Lakeshore CRM

A CRM for the Business Development and Marketing teams of VPS Lakeshore Hospital, Kochi.
It covers what a hospital growth team uses from Salesforce Health Cloud — enquiry-to-patient
conversion, referral and provider relationships, accounts and tie-ups, campaigns, activities
and reporting — shaped around the teams' own procedures.

It is not a clinical system: no diagnoses, results or notes are stored, and the HIS remains the
system of record. See [docs/PRD.md](docs/PRD.md) for the requirements and how they were gathered.

> **This repository is public.** It contains code only. Never commit real patient, doctor, client
> or financial data, and never commit `.env`. All data shipped with the app is fictional.

## What is in it

| Area | Screens |
| --- | --- |
| Patients | **Enquiries** (list, board, stage path, first-response clock) · **Patients** (identity, consent, timeline) |
| Business development | **Referral doctors** (auto-classed A+ / A / B / C) · **Referrals** (every partner referral, with the feedback loop) · **Accounts** · **Tie-ups** (pipeline board) · **Agreements** (register with renewal alerts) · **Visits & tasks** (my day, week ahead with suggested visits, daily field report, team) |
| Marketing | **Campaigns** (activity plan, budget against actual, attributed funnel, cost per enquiry) · **Events** (CMEs, camps, talks; attendees to enquiries) · **Outreach lists** (who to contact for a campaign, consent always enforced) · **Feedback** (Net Promoter Score, and the call-back queue for unhappy patients) |
| Insight | **Home** (targets, what needs attention) · **Reports** (monthly MIS, marketing scorecard, referral analysis, team) · **Administration** (users, targets, settings, import from CSV, API keys, audit log) |
| For referring doctors | **Referrer portal** at `/portal`: refer a patient, and see what happened to each one |
| For patients | **Feedback page** at `/f/<token>`: one question, one optional comment, answered once |
| For other systems | `POST /api/v1/enquiries` (website, WhatsApp bot, call centre) · CSV export from every list |

## Run it locally

Needs Node 22 and PostgreSQL 16 or later.

```bash
cp .env.example .env        # then set DATABASE_URL and the seed passwords
npm install
npm run db:deploy           # create the tables
npm run db:seed             # reference data, the administrator and (with SEED_DEMO=1) demo data
npm run dev                 # http://localhost:3000
```

Sign in with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.

### Demo data

With `SEED_DEMO=1`, the seed also loads a fictional hospital: 18 demo users, about 150 referring
doctors, 90 accounts, six months of enquiries, visits, campaigns, events, tie-ups and agreements.
Every person and organisation is invented, and phone numbers start with 5 so they cannot be real
Indian mobiles. The demo users share `SEED_DEMO_PASSWORD`:

| Sign in as | To see |
| --- | --- |
| `bd.head@lakeshore.demo` | Everything BD and marketing, including reports |
| `ref.aluva@lakeshore.demo` | A referral executive's day: doctors, visits, referrals |
| `corporate.manager@lakeshore.demo` | Tie-ups and agreements |
| `international.exec@lakeshore.demo` | International enquiries and facilitators |
| `marketing.manager@lakeshore.demo` | Campaigns, events, the scorecard |
| `enquiry.desk1@lakeshore.demo` | The enquiry work queue |
| `leadership@lakeshore.demo` | Read-only dashboards |

To try the referrer portal, open a doctor's page as a BD user, choose **Give access**, and sign in
at `/portal` with that doctor's mobile number and the code shown.

Never load demo data into a production database: the seed refuses when `NODE_ENV=production`.

## Run it with Docker

```bash
cp .env.example .env        # set POSTGRES_PASSWORD, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
docker compose up -d --build
```

This starts PostgreSQL, applies migrations and the seed, and serves the app on
`127.0.0.1:8080`. Put it behind the HTTPS reverse proxy, as with the other Lakeshore apps.
`COOKIE_SECURE` defaults to `true` under compose, so sign-in works only over HTTPS; set it to
`false` only to try the stack on plain `http://localhost`.

## Tests

```bash
npm test             # unit tests: the business rules, dates, access control, forms, CSV import
npm run typecheck
npm run lint
npm run test:e2e     # browser tests of the main flows, as each role (see below)
```

The end-to-end run drives a real browser through the flows a pilot depends on — enquiry to
admission, field visit and referral capture, the referrer portal, tie-up to agreement, campaign
attribution through the intake API, CSV import, outreach lists, patient feedback, the visit
planner, exports, and what each role may not do. It needs the app
running against a database with the demo seed, and creates records prefixed `E2E`, so point it at
a throwaway database. First time only: `npx playwright install chromium`.

## How it is built

The same stack as the other Lakeshore applications: Next.js (App Router), React, Tailwind,
Prisma on PostgreSQL, Docker.

```text
app/(app)/            Staff screens; each page checks the session itself
app/portal/           Referrer portal: its own sign-in, cookie and session table
app/api/v1/           Enquiry intake for other systems (API key)
app/api/export/       CSV exports
actions/              Server actions; every one checks the user and their role
components/ui/        The design system: buttons, cards, tables, form dialog, stage path, charts
lib/metrics.ts        The business rules as pure functions (classification, funnel, agreements…)
lib/import-plan.ts    What a CSV import would do, worked out before anything is written
lib/data/             Queries shared by screens and exports
lib/auth/             Sessions, passwords, roles
prisma/               Schema, migrations, seed
tests/                Unit tests and the end-to-end flow test
```

Things worth knowing before changing it:

- **Read the Next.js docs in `node_modules/next/dist/docs/`** before using a Next API; this
  version differs from older ones (see `AGENTS.md`).
- **Dates are IST.** "Today" and "this month" are computed in `lib/dates.ts`, never in the
  server's time zone.
- **Derived, not stored.** A doctor's class and an agreement's expiring or expired state are
  computed when read, so they cannot go stale.
- **Two kinds of funnel number.** Rates follow the enquiries received in a period; volumes
  against target count what happened in it. `lib/data/performance.ts` explains why.
- **A referral** is an enquiry that came through a partner: a named referrer, or an organisation
  that sent the patient. One pipeline, one tracker.
- **Outreach goes through consent.** `outreachWhere` in `lib/data/outreach.ts` is the only way a
  contact list is built, and it always narrows to people who agreed to marketing and have not
  opted out. Saved lists store filters, not people.

## Design

VPS Lakeshore 2.0 in blue and white: Lakeshore navy leads on a white canvas, the logo's blue is
the working accent, its crimson is used sparingly, and type is DM Sans in Light, Regular and
SemiBold. Tokens are in `app/globals.css`; use the Tailwind names (`text-navy`, `bg-blue-tint`,
`text-ink-2`), never hex. Every screen works at 360px wide.

## Security and privacy

- Personal data under the DPDP Act 2023: consent, preferred channel and do-not-contact are
  recorded per patient; no clinical data is held.
- Passwords and portal access codes are hashed with scrypt; session tokens and API keys are
  stored only as SHA-256 hashes.
- Every server action re-checks the signed-in user and their role; pages do not rely on hidden
  buttons.
- The referrer portal shows a doctor only their own referrals, and only status and the note
  written for them — never billing or internal notes.
- Outreach exports are limited to the people who run campaigns, contain only consenting
  patients, and are each written to the audit log.
- A feedback link carries a random token and nothing else, and can be answered once.
- Sign-ins and changes are written to the audit log.
- Before a production pilot: serve over HTTPS only, replace local accounts with the hospital's
  single sign-on, replace portal access codes with an SMS one-time code, and agree retention
  periods with the data protection lead.
