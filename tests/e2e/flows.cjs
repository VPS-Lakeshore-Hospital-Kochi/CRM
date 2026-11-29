/**
 * End-to-end check of the main flows, in a real browser, as each role.
 *
 * Needs the app running against a database loaded with the demo seed (SEED_DEMO=1):
 *
 *   npm run dev            # in one terminal
 *   npm run test:e2e       # in another
 *
 * BASE_URL defaults to http://localhost:3000; the demo users' password is read from
 * SEED_DEMO_PASSWORD (.env). The run creates records prefixed "E2E"; use a throwaway database.
 */
require("dotenv/config");
const { chromium } = require("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const PW = process.env.SEED_DEMO_PASSWORD;
if (!PW) throw new Error("SEED_DEMO_PASSWORD is not set");
const results = [];
const ok = (name, cond, detail = "") => { results.push([cond ? "PASS" : "FAIL", name, detail]); if (!cond) console.log("FAIL", name, detail); };

async function signIn(context, email) {
  const page = await context.newPage();
  await page.goto(`${base}/login`);
  await page.fill("#email", email);
  await page.fill("#password", PW);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 }), page.click("button[type=submit]")]);
  return page;
}
const field = (page, name) => page.locator(`dialog[open] [name="${name}"]`);
async function submitDialog(page) {
  await page.locator("dialog[open] button[type=submit]").click();
}
async function openDialog(page, label) {
  await page.getByRole("button", { name: label, exact: true }).first().click();
  await page.locator("dialog[open]").waitFor();
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const newContext = async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    c.on("page", (p) => { p.on("pageerror", (e) => errors.push(`${p.url()} :: ${e.message}`)); p.on("console", (m) => m.type() === "error" && errors.push(`${p.url()} :: ${m.text()}`)); });
    return c;
  };

  // 0. Unauthenticated access
  const anon = await newContext();
  const a = await anon.newPage();
  await a.goto(`${base}/enquiries`);
  ok("anonymous is sent to sign-in", a.url().endsWith("/login"), a.url());
  const exp = await a.request.get(`${base}/api/export/enquiries`);
  ok("anonymous export is refused", exp.status() === 401, String(exp.status()));
  const apiNoKey = await a.request.post(`${base}/api/v1/enquiries`, { data: { name: "x", mobile: "9999999999" } });
  ok("API without key is refused", apiNoKey.status() === 401, String(apiNoKey.status()));
  await a.goto(`${base}/login`);
  await a.fill("#email", "bd.head@lakeshore.demo"); await a.fill("#password", "wrong-password-123"); await a.click("button[type=submit]");
  await a.locator("form [role=alert]").waitFor();
  ok("wrong password is rejected", (await a.locator("form [role=alert]").innerText()).includes("do not match"));
  ok("a failed sign-in keeps the email", (await a.inputValue("#email")) === "bd.head@lakeshore.demo");

  // 1. Enquiry desk: create → call → appointment → walked in → link patient
  const deskCtx = await newContext();
  const desk = await signIn(deskCtx, "enquiry.desk1@lakeshore.demo");
  await desk.goto(`${base}/enquiries`);
  await openDialog(desk, "New enquiry");
  await submitDialog(desk);
  ok("empty enquiry form is blocked by the browser", await desk.locator("dialog[open]").isVisible());
  await field(desk, "name").fill("E2E Test Patient");
  await field(desk, "mobile").fill("+91 55512 34567");
  await field(desk, "interest").fill("Knee pain consultation");
  await submitDialog(desk);
  await desk.waitForURL(/\/enquiries\/[a-z0-9-]+$/, { timeout: 30000 });
  const enquiryUrl = desk.url();
  ok("enquiry created and opened", /ENQ-\d{4}-\d{5}/.test(await desk.locator("main").innerText()));
  ok("mobile normalised", (await desk.locator("main").innerText()).includes("5551234567"));
  ok("new enquiry awaits response", (await desk.locator("main").innerText()).includes("Awaiting first response"));

  await openDialog(desk, "Log a call");
  await field(desk, "notes").fill("Spoke to the patient; wants a morning slot.");
  await submitDialog(desk);
  await desk.locator("dialog[open]").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await desk.getByText("Spoke to the patient").waitFor({ timeout: 30000 });
  ok("call logged and enquiry connected", await desk.locator('button[aria-current="step"]', { hasText: "Connected" }).count() === 1);

  await openDialog(desk, "Appointment");
  await field(desk, "appointmentAt").fill("2026-12-05T10:30");
  await field(desk, "appointmentDoctor").fill("Dr. Orthopaedics");
  await submitDialog(desk);
  await desk.locator('button[aria-current="step"]', { hasText: "Appointment" }).waitFor({ timeout: 30000 });
  ok("appointment booked moves stage", (await desk.locator("main").innerText()).includes("5 Dec"));

  await desk.getByRole("button", { name: "Walked in", exact: true }).click();
  await desk.locator('button[aria-current="step"]', { hasText: "Walked in" }).waitFor({ timeout: 30000 });
  ok("path click moves to walked in", (await desk.locator("main").innerText()).includes("walked in"));

  await desk.getByRole("button", { name: "Link or create patient" }).click();
  await desk.getByText("No hospital number yet").waitFor({ timeout: 30000 });
  ok("patient created from enquiry", true);

  await openDialog(desk, "Mark lost");
  await field(desk, "lostReason").selectOption("PRICE");
  await submitDialog(desk);
  await desk.getByText("Click a stage above to reopen it.").waitFor({ timeout: 30000 });
  ok("mark lost works", (await desk.locator("main").innerText()).includes("Price"));
  await desk.getByRole("button", { name: "Walked in", exact: true }).click();
  await desk.locator('button[aria-current="step"]', { hasText: "Walked in" }).waitFor({ timeout: 30000 });
  ok("lost enquiry can be reopened", true);

  await desk.goto(`${base}/admin`);
  ok("enquiry desk cannot open admin", new URL(desk.url()).pathname === "/", desk.url());
  await desk.goto(`${base}/reports`);
  ok("enquiry desk cannot open reports", new URL(desk.url()).pathname === "/", desk.url());
  await desk.goto(`${base}/doctors`);
  ok("enquiry desk sees no 'Add doctor'", (await desk.getByRole("button", { name: "Add doctor" }).count()) === 0);

  // 2. Referral executive: visit, referral, portal access
  const execCtx = await newContext();
  const exec = await signIn(execCtx, "ref.aluva@lakeshore.demo");
  await exec.goto(`${base}/doctors?owner=me`);
  await exec.locator("tbody tr a").first().click();
  await exec.waitForURL(/\/doctors\/[a-z0-9-]+$/);
  const doctorUrl = exec.url();
  const doctorName = (await exec.locator("h1").innerText()).trim();
  const doctorMobile = (await exec.locator('a[href^="tel:"]').first().innerText()).trim();

  await openDialog(exec, "Log a visit");
  await field(exec, "notes").fill("E2E visit: discussed cardiology referrals.");
  await field(exec, "followUp").fill("E2E send consultant roster");
  await submitDialog(exec);
  await exec.getByText("E2E visit: discussed cardiology referrals.").waitFor({ timeout: 30000 });
  ok("visit logged on doctor", true);
  ok("follow-up task created", (await exec.getByText("E2E send consultant roster").count()) > 0);
  ok("last met is today", (await exec.locator("main").innerText()).toLowerCase().includes("today"));

  await openDialog(exec, "Add referral");
  await field(exec, "name").fill("E2E Referred Patient");
  await field(exec, "mobile").fill("5559876543");
  await field(exec, "interest").fill("Chest pain evaluation");
  await field(exec, "urgent").check();
  await submitDialog(exec);
  await exec.getByRole("link", { name: "E2E Referred Patient" }).waitFor({ timeout: 30000 });
  ok("field referral added to doctor", (await exec.locator("main").innerText()).includes("Urgent"));

  await openDialog(exec, "Give access");
  await submitDialog(exec);
  const code = (await exec.locator("dialog[open] code").innerText()).trim();
  ok("portal access code issued", /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(code), code);
  await exec.locator("dialog[open] button", { hasText: "Done" }).click();

  // Insurer: visit + referral from an organisation
  await exec.goto(`${base}/accounts?type=TPA`);
  await exec.locator("tbody tr a").first().click();
  await exec.waitForURL(/\/accounts\/[a-z0-9-]+$/);
  const tpaName = (await exec.locator("h1").innerText()).trim();
  await openDialog(exec, "Log a visit");
  await field(exec, "notes").fill("E2E met the provider network team.");
  await submitDialog(exec);
  await exec.getByText("E2E met the provider network team.").waitFor({ timeout: 30000 });
  ok("visit logged on insurer/TPA account", true);
  await openDialog(exec, "Add referral");
  await field(exec, "name").fill("E2E Insurer Patient");
  await field(exec, "mobile").fill("5551112222");
  await submitDialog(exec);
  await exec.getByRole("link", { name: "E2E Insurer Patient" }).waitFor({ timeout: 30000 });
  ok("referral added from TPA account", true);
  await exec.goto(`${base}/referrals?partner=PAYER&q=E2E`);
  ok("TPA referral in tracker under payers", (await exec.locator("main").innerText()).includes("E2E Insurer Patient"));
  await exec.goto(`${base}/activities?tab=visits`);
  const report = await exec.locator("main").innerText();
  ok("daily report lists both visits", report.includes(doctorName) && report.includes(tpaName), `${doctorName} / ${tpaName}`);

  // 3. Referrer portal
  const docCtx = await newContext();
  const doc = await docCtx.newPage();
  await doc.goto(`${base}/portal`);
  ok("portal requires sign-in", doc.url().endsWith("/portal/sign-in"), doc.url());
  await doc.fill("#mobile", doctorMobile); await doc.fill("#code", "AAAAA-AAAAA"); await doc.click("button[type=submit]");
  await doc.locator("form [role=alert]").waitFor();
  ok("portal rejects a wrong code", (await doc.locator("form [role=alert]").innerText()).includes("do not match"));
  await doc.fill("#mobile", doctorMobile); await doc.fill("#code", code.toLowerCase());
  await Promise.all([doc.waitForURL(`${base}/portal`, { timeout: 30000 }), doc.click("button[type=submit]")]);
  const portalText = await doc.locator("body").innerText();
  ok("portal shows the doctor's own name", portalText.includes(doctorName));
  ok("portal lists the BD-added referral", portalText.includes("E2E Referred Patient"));
  ok("portal shows no billing", !/₹|Billed|revenue/i.test(portalText));
  ok("portal masks the patient's mobile", !portalText.includes("5559876543") && portalText.includes("6543"));
  await doc.getByRole("button", { name: "Refer a patient" }).click();
  await doc.locator("dialog[open]").waitFor();
  await field(doc, "name").fill("E2E Portal Patient");
  await field(doc, "mobile").fill("5554443333");
  await field(doc, "interest").fill("Suspected gallstones");
  await submitDialog(doc);
  await doc.getByText("E2E Portal Patient").waitFor({ timeout: 30000 });
  ok("doctor's referral appears in the portal", true);
  await doc.goto(`${base}/enquiries`);
  ok("portal session cannot reach staff pages", doc.url().endsWith("/login"), doc.url());
  await doc.goto(`${base}/portal`);

  // 4. Staff sees the portal referral; closes the loop; doctor sees the note
  await exec.goto(`${base}/referrals?view=portal`);
  ok("portal referral reaches the tracker", (await exec.locator("main").innerText()).includes("E2E Portal Patient"));
  await exec.getByRole("link", { name: "E2E Portal Patient" }).click();
  await exec.waitForURL(/\/enquiries\//);
  ok("portal referral is owned by the doctor's relationship owner", (await exec.locator("main").innerText()).includes("Jisha Antony"));
  await exec.getByRole("button", { name: "Walked in", exact: true }).click();
  await exec.locator('button[aria-current="step"]', { hasText: "Walked in" }).waitFor({ timeout: 30000 });
  await exec.getByText("Feedback due").first().waitFor({ timeout: 30000 });
  await openDialog(exec, "Send feedback");
  await field(exec, "referrerNote").fill("Seen by the surgical team; scheduled for laparoscopic surgery next week.");
  await submitDialog(exec);
  await exec.getByText("Feedback sent").waitFor({ timeout: 30000 });
  ok("feedback recorded", true);
  await doc.reload();
  const after = await doc.locator("body").innerText();
  ok("doctor sees status and the hospital's note", after.includes("scheduled for laparoscopic surgery") && after.includes("Seen"));

  // 5. Tie-up to agreement (corporate manager)
  const corpCtx = await newContext();
  const corp = await signIn(corpCtx, "corporate.manager@lakeshore.demo");
  await corp.goto(`${base}/tieups`);
  await openDialog(corp, "New tie-up");
  await field(corp, "name").fill("E2E Corp – annual health checks");
  await field(corp, "accountId").selectOption({ index: 3 });
  await field(corp, "type").selectOption("HEALTH_CHECK");
  await field(corp, "expectedValue").fill("1500000");
  await submitDialog(corp);
  await corp.waitForURL(/\/tieups\/[a-z0-9-]+$/, { timeout: 30000 });
  await corp.getByRole("button", { name: "Won", exact: true }).click();
  await corp.locator('button[aria-current="step"]', { hasText: "Won" }).waitFor({ timeout: 30000 });
  ok("tie-up created and won", (await corp.locator("main").innerText()).includes("Won, but no agreement recorded yet"));
  await corp.locator("section", { hasText: "Agreements" }).getByRole("button", { name: "Add" }).first().click();
  await corp.locator("dialog[open]").waitFor();
  await submitDialog(corp);
  await corp.getByText("days left").waitFor({ timeout: 30000 });
  ok("agreement recorded from a won tie-up", true);
  await corp.goto(`${base}/agreements`);
  await corp.getByRole("button", { name: "Renew" }).first().click();
  await corp.locator("dialog[open]").waitFor();
  await submitDialog(corp);
  await corp.locator("dialog[open]").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await corp.goto(`${base}/agreements?view=all`);
  ok("renewal marks the old agreement renewed", (await corp.locator("main").innerText()).includes("Renewed"));

  // 6. Marketing: campaign + event attendee → enquiry
  const mktCtx = await newContext();
  const mkt = await signIn(mktCtx, "marketing.manager@lakeshore.demo");
  await mkt.goto(`${base}/campaigns`);
  await openDialog(mkt, "New activity");
  await field(mkt, "name").fill("E2E Monsoon fever clinic");
  await field(mkt, "stream").selectOption({ index: 1 });
  await field(mkt, "budgetHead").selectOption({ index: 1 });
  await field(mkt, "budget").fill("200000");
  await field(mkt, "targetEnquiries").fill("50");
  await submitDialog(mkt);
  await mkt.waitForURL(/\/campaigns\/[a-z0-9-]+$/, { timeout: 30000 });
  const campaignText = await mkt.locator("main").innerText();
  const campaignCode = (campaignText.match(/Code (C\d{4}-[A-Z]{3})/) || [])[1];
  ok("campaign created with a code", Boolean(campaignCode), campaignCode);
  await mkt.goto(`${base}/events?view=past&type=MEDICAL_CAMP`);
  await mkt.locator("tbody tr a").first().click();
  await mkt.waitForURL(/\/events\/[a-z0-9-]+$/);
  await mkt.locator("section", { hasText: "People met" }).getByRole("button", { name: "Add" }).first().click();
  await mkt.locator("dialog[open]").waitFor();
  await field(mkt, "name").fill("E2E Camp Visitor");
  await field(mkt, "mobile").fill("5557778888");
  await submitDialog(mkt);
  await mkt.getByText("E2E Camp Visitor").waitFor({ timeout: 30000 });
  ok("camp attendee added with an enquiry", (await mkt.locator("tr", { hasText: "E2E Camp Visitor" }).innerText()).includes("New"));

  // 7. Admin: API key, intake API, settings, export
  const adminCtx = await newContext();
  const admin = await signIn(adminCtx, "admin@lakeshore.demo");
  await admin.goto(`${base}/admin?tab=keys`);
  await openDialog(admin, "New key");
  await field(admin, "name").fill("E2E website form");
  await submitDialog(admin);
  const apiKey = (await admin.locator("dialog[open] code").innerText()).trim();
  ok("API key issued", apiKey.startsWith("lcrm_"), apiKey.slice(0, 10));
  await admin.locator("dialog[open] button", { hasText: "Done" }).click();
  const post = (data, key = apiKey) => admin.request.post(`${base}/api/v1/enquiries`, { data, headers: { Authorization: `Bearer ${key}` } });
  const r1 = await post({ name: "E2E API Lead", mobile: "+91 55500 99887", interest: "Fever clinic", campaignCode, source: "META_ADS" });
  const j1 = await r1.json();
  ok("API creates an enquiry", r1.status() === 201 && /^ENQ-/.test(j1.ref), JSON.stringify(j1));
  const r2 = await post({ name: "E2E API Lead", mobile: "05550099887" });
  const j2 = await r2.json();
  ok("API de-duplicates the same mobile", r2.status() === 200 && j2.duplicate === true && j2.ref === j1.ref, JSON.stringify(j2));
  const r3 = await post({ name: "" });
  ok("API rejects an invalid body", r3.status() === 422, String(r3.status()));
  const r4 = await post({ name: "x", mobile: "5550000000" }, "lcrm_wrong");
  ok("API rejects a wrong key", r4.status() === 401, String(r4.status()));
  await admin.goto(`${base}/search?q=E2E+API+Lead`);
  await admin.getByRole("link", { name: /E2E API Lead/ }).first().click();
  await admin.waitForURL(/\/enquiries\//);
  ok("API enquiry attributed to the campaign", (await admin.locator("main").innerText()).includes("E2E Monsoon fever clinic"));

  for (const entity of ["enquiries?period=7d", "doctors", "accounts", "agreements", "campaigns", "visits"]) {
    const res = await admin.request.get(`${base}/api/export/${entity}`);
    const text = await res.text();
    ok(`export ${entity}`, res.status() === 200 && text.split("\r\n").length > 1 && res.headers()["content-type"].includes("text/csv"), `${res.status()} rows=${text.split("\r\n").length}`);
  }
  await admin.goto(`${base}/admin?tab=settings`);
  await openDialog(admin, "Edit settings");
  await field(admin, "aPlus").fill("3");
  await submitDialog(admin);
  await admin.locator("dialog[open] [role=alert]").first().waitFor({ timeout: 30000 });
  ok("settings reject inconsistent class thresholds", true);
  await field(admin, "aPlus").fill("20");
  await field(admin, "agreementAlertDays").fill("45");
  await submitDialog(admin);
  await admin.getByText("45 days before the end date").waitFor({ timeout: 30000 });
  ok("settings saved", true);
  await openDialog(admin, "Edit settings");
  await field(admin, "agreementAlertDays").fill("60");
  await submitDialog(admin);
  await admin.getByText("60 days before the end date").waitFor({ timeout: 30000 });
  await admin.goto(`${base}/admin?tab=audit`);
  const auditText = await admin.locator("main").innerText();
  ok("audit log records the work", auditText.includes("Changed CRM settings") && auditText.includes("Issued API key"));

  // 8. Leadership is read-only
  const leadCtx = await newContext();
  const lead = await signIn(leadCtx, "leadership@lakeshore.demo");
  await lead.goto(enquiryUrl);
  ok("leadership sees no edit buttons", (await lead.getByRole("button", { name: "Edit" }).count()) === 0 && (await lead.getByRole("button", { name: "Log a call" }).count()) === 0);
  await lead.goto(`${base}/reports`);
  ok("leadership can open reports", new URL(lead.url()).pathname === "/reports");
  await lead.goto(`${base}/accounts`);
  await lead.locator("tbody tr a").first().click();
  await lead.waitForURL(/\/accounts\/[a-z0-9-]+$/);
  ok("leadership cannot log calls, visits or tasks", (await lead.getByRole("button", { name: /Log a call|Log a visit|Task|Add referral|Mark done/ }).count()) === 0);

  // A person changes their own password; the old one stops working
  await admin.goto(`${base}/admin?tab=users`);
  await openDialog(admin, "New user");
  await field(admin, "name").fill("E2E New Joiner");
  await field(admin, "email").fill("e2e.joiner@lakeshore.demo");
  await field(admin, "password").fill("first-password-123");
  await submitDialog(admin);
  await admin.getByText("e2e.joiner@lakeshore.demo").waitFor({ timeout: 30000 });
  const joinCtx = await newContext();
  const join = await joinCtx.newPage();
  const login = async (page, password) => {
    await page.goto(`${base}/login`);
    await page.fill("#email", "e2e.joiner@lakeshore.demo");
    await page.fill("#password", password);
    await page.click("button[type=submit]");
  };
  await login(join, "first-password-123");
  await join.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  await join.goto(`${base}/account`);
  await openDialog(join, "Change password");
  await field(join, "current").fill("not-my-password");
  await field(join, "next").fill("second-password-456");
  await field(join, "again").fill("second-password-456");
  await submitDialog(join);
  await join.locator("dialog[open]").getByText("That is not your current password").waitFor({ timeout: 30000 });
  ok("password change needs the current password", true);
  ok("a refused save keeps what was typed", (await field(join, "next").inputValue()) === "second-password-456");
  await field(join, "current").fill("first-password-123");
  await submitDialog(join);
  await join.locator("dialog[open]").waitFor({ state: "detached", timeout: 30000 });
  const again = await (await newContext()).newPage();
  await login(again, "first-password-123");
  await again.locator("form [role=alert]").waitFor({ timeout: 30000 });
  ok("the old password no longer signs in", true);
  await login(again, "second-password-456");
  await again.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  ok("the new password signs in", true);

  // 9. Import: check first, then import; duplicates and bad rows are left out
  await admin.goto(`${base}/admin?tab=import`);
  await admin.locator("#import-text").fill(
    ["Doctor name,Speciality,City,Contact No,Email", "E2E Import One,Cardiology & CTVS,Aluva,+91 55533 30001,", "Dr. E2E Import Two,,Pala,5553330002,two@example.org", "E2E Import One,,aluva,,", "E2E Broken,Astrology,Kochi,12,nope"].join("\n"),
  );
  await admin.getByRole("button", { name: "Check the file" }).click();
  await admin.getByRole("button", { name: "Import 2 rows" }).waitFor({ timeout: 30000 });
  const checkText = await admin.locator("main").innerText();
  ok("import check counts ready, repeated and broken rows", /Ready to import\s*2/.test(checkText) && checkText.includes("appears earlier in this file") && checkText.includes("Speciality “Astrology” is not in the CRM"));
  await admin.goto(`${base}/search?q=E2E+Import`);
  ok("checking a file writes nothing", (await admin.locator("main").innerText()).includes("Nothing matches"));
  await admin.goto(`${base}/admin?tab=import`);
  await admin.locator("#import-text").fill(["Name,Speciality,Town,Mobile", "E2E Import One,Cardiology & CTVS,Aluva,+91 55533 30001", "Dr. E2E Import Two,,Pala,5553330002"].join("\n"));
  await admin.getByRole("button", { name: "Check the file" }).click();
  await admin.getByRole("button", { name: "Import 2 rows" }).click();
  await admin.getByText("Imported 2 rows.").waitFor({ timeout: 30000 });
  await admin.getByRole("button", { name: "Check the file" }).click();
  await admin.getByText("is already in the CRM").first().waitFor({ timeout: 30000 });
  ok("importing the same file again adds nothing", /Ready to import\s*0/.test(await admin.locator("main").innerText()));
  await admin.goto(`${base}/search?q=E2E+Import`);
  ok("imported doctors are in the CRM", (await admin.locator("main").innerText()).includes("Dr. E2E Import Two"));
  const template = await admin.request.get(`${base}/api/export/template-doctors`);
  ok("import template downloads", template.status() === 200 && (await template.text()).includes("Name,Qualification,Speciality"));

  // 10. Outreach lists: consent is always enforced, exports are restricted and audited
  await mkt.goto(`${base}/outreach?outcome=visited&within=180`);
  const outreachText = await mkt.locator("main").innerText();
  const figure = (label) => Number(((outreachText.match(new RegExp(label + "\\s*([\\d,]+)")) || [])[1] || "0").replace(/,/g, ""));
  const matching = figure("Match the filters"), reachable = figure("Can be contacted"), noConsent = figure("Left out: no consent");
  ok("outreach leaves out people without consent", reachable > 0 && noConsent > 0 && reachable < matching, `${matching}/${reachable}/${noConsent}`);
  const outreachCsv = await mkt.request.get(`${base}/api/export/outreach?outcome=visited&within=180`);
  const outreachRows = (await outreachCsv.text()).trim().split("\r\n").length - 1;
  ok("outreach export holds exactly the contactable people", outreachCsv.status() === 200 && outreachRows === reachable, `${outreachRows} vs ${reachable}`);
  const deskOutreach = await desk.request.get(`${base}/api/export/outreach`);
  ok("enquiry desk cannot export an outreach list", deskOutreach.status() === 403, String(deskOutreach.status()));
  await openDialog(mkt, "Save this list");
  await field(mkt, "name").fill("E2E visited in six months");
  await submitDialog(mkt);
  await mkt.getByRole("link", { name: "E2E visited in six months" }).waitFor({ timeout: 30000 });
  ok("outreach list saved", true);
  await admin.goto(`${base}/admin?tab=audit&q=outreach`);
  ok("outreach export is in the audit log", (await admin.locator("main").innerText()).includes("Exported an outreach list"));

  // 11. Patient feedback: link → public answer → call-back queue → follow-up
  await desk.goto(enquiryUrl);
  await openDialog(desk, "Feedback link");
  await submitDialog(desk);
  const link = (await desk.locator("dialog[open] code").innerText()).trim();
  ok("feedback link created", /\/f\/[A-Za-z0-9_-]{10,}$/.test(link), link);
  await desk.locator("dialog[open] button", { hasText: "Done" }).click();
  const patientCtx = await newContext();
  const patient = await patientCtx.newPage();
  await patient.goto(link);
  await patient.locator("button[type=submit]").click();
  ok("feedback needs a score", (await patient.getByText("Thank you.").count()) === 0);
  await patient.locator("label", { hasText: /^3$/ }).click();
  await patient.locator("#comment").fill("E2E waited a long time at billing.");
  await patient.locator('input[name="mayContact"]').check();
  await patient.locator("button[type=submit]").click();
  await patient.getByText("Thank you.").waitFor({ timeout: 30000 });
  await patient.goto(link);
  ok("a feedback link works once", (await patient.locator("body").innerText()).includes("we already have your answer"));
  await patient.goto(`${base}/f/not-a-real-token-123`);
  ok("an unknown feedback link says so", (await patient.locator("body").innerText()).includes("This link is not valid"));
  await desk.goto(`${base}/feedback`);
  const row = desk.locator("tr", { hasText: "E2E waited a long time at billing." });
  ok("unhappy answer is in the call-back queue", (await row.count()) === 1 && (await row.innerText()).includes("Detractor"));
  await row.getByRole("button", { name: "Record" }).click();
  await desk.locator("dialog[open]").waitFor();
  await field(desk, "followUpNote").fill("E2E called and apologised.");
  await submitDialog(desk);
  await desk.locator("dialog[open]").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await desk.waitForTimeout(800);
  ok("followed-up answer leaves the queue", (await desk.locator("tr", { hasText: "E2E waited a long time at billing." }).count()) === 0);

  // 12. Week ahead: plan a suggested visit
  await exec.goto(`${base}/activities?tab=week`);
  const suggestion = exec.locator("section", { hasText: "Doctors due a visit" }).locator("li").first();
  const suggested = (await suggestion.locator("a").first().innerText()).trim();
  await suggestion.getByRole("button", { name: "Plan" }).click();
  await exec.locator("dialog[open]").waitFor();
  await submitDialog(exec);
  await exec.locator("section", { hasText: "The next seven days" }).getByText(`Visit – ${suggested}`).waitFor({ timeout: 30000 });
  ok("a suggested visit is added to the week", (await exec.locator("section", { hasText: "Doctors due a visit" }).getByRole("link", { name: suggested }).count()) === 0, suggested);

  // 13. Revoke portal access ends the doctor's session
  await exec.goto(doctorUrl);
  await exec.getByRole("button", { name: "Switch off" }).click();
  await exec.getByRole("button", { name: "Yes" }).click();
  await exec.getByText("Off. Give access").waitFor({ timeout: 30000 });
  await doc.goto(`${base}/portal`);
  ok("revoking access signs the doctor out", doc.url().endsWith("/portal/sign-in"), doc.url());

  await browser.close();
  const failed = results.filter((r) => r[0] === "FAIL");
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  for (const r of results) console.log(r[0], "-", r[1], r[0] === "FAIL" ? r[2] : "");
  if (errors.length) console.log("\nBROWSER ERRORS\n" + [...new Set(errors)].join("\n"));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error("CRASH", e.message.split("\n").slice(0, 6).join("\n")); for (const r of results) console.log(r[0], "-", r[1], r[2]); process.exit(2); });
