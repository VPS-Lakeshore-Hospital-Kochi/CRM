import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  achievement,
  achievementTone,
  agreementState,
  classifyDoctor,
  costPer,
  enquiryRef,
  funnelRates,
  normaliseMobile,
  responseState,
  timestampsForStage,
  type StageTimestamps,
} from "@/lib/metrics";

const at = (iso: string) => new Date(iso);
const NOW = at("2026-11-15T06:00:00Z");
const none: StageTimestamps = { connectedAt: null, walkedInAt: null, admittedAt: null, closedAt: null };

describe("classifyDoctor", () => {
  it("uses lower bounds, so the gaps in the SOP's bands fall to the lower class", () => {
    assert.equal(classifyDoctor(25), "A_PLUS");
    assert.equal(classifyDoctor(20), "A_PLUS");
    assert.equal(classifyDoctor(17), "A"); // between the SOP's "10–15" and "minimum 20"
    assert.equal(classifyDoctor(10), "A");
    assert.equal(classifyDoctor(9.9), "B");
    assert.equal(classifyDoctor(5), "B");
    assert.equal(classifyDoctor(1), "C");
    assert.equal(classifyDoctor(0.67), "UNCLASSIFIED"); // two referrals in three months
    assert.equal(classifyDoctor(0), "UNCLASSIFIED");
  });

  it("follows the thresholds an administrator sets", () => {
    assert.equal(classifyDoctor(8, { aPlus: 8, a: 4, b: 2, c: 1 }), "A_PLUS");
    assert.equal(classifyDoctor(3, { aPlus: 8, a: 4, b: 2, c: 1 }), "B");
  });
});

describe("agreementState", () => {
  const base = { status: "ACTIVE" as const, renewedById: null };
  it("derives expiring and expired from the end date", () => {
    assert.equal(agreementState({ ...base, endDate: at("2027-06-01T00:00:00Z") }, NOW, 60), "ACTIVE");
    assert.equal(agreementState({ ...base, endDate: at("2026-12-20T00:00:00Z") }, NOW, 60), "EXPIRING");
    assert.equal(agreementState({ ...base, endDate: at("2026-11-01T00:00:00Z") }, NOW, 60), "EXPIRED");
  });
  it("respects the alert window", () => {
    const endDate = at("2026-12-20T00:00:00Z"); // 35 days out
    assert.equal(agreementState({ ...base, endDate }, NOW, 30), "ACTIVE");
    assert.equal(agreementState({ ...base, endDate }, NOW, 45), "EXPIRING");
  });
  it("a renewed agreement is neither expiring nor expired", () => {
    assert.equal(agreementState({ ...base, renewedById: "next", endDate: at("2026-11-01T00:00:00Z") }, NOW, 60), "RENEWED");
  });
  it("draft and terminated are reported as stored, whatever the dates", () => {
    assert.equal(agreementState({ status: "DRAFT", endDate: at("2026-11-01T00:00:00Z") }, NOW, 60), "DRAFT");
    assert.equal(agreementState({ status: "TERMINATED", endDate: at("2027-11-01T00:00:00Z") }, NOW, 60), "TERMINATED");
  });
});

describe("timestampsForStage", () => {
  it("fills every milestone passed when a stage is skipped", () => {
    const t = timestampsForStage("WALKED_IN", none, NOW);
    assert.deepEqual(t, { connectedAt: NOW, walkedInAt: NOW, admittedAt: null, closedAt: null });
  });
  it("keeps the times already recorded", () => {
    const connectedAt = at("2026-11-10T05:00:00Z");
    const t = timestampsForStage("ADMITTED", { ...none, connectedAt }, NOW);
    assert.equal(t.connectedAt, connectedAt);
    assert.equal(t.walkedInAt, NOW);
    assert.equal(t.admittedAt, NOW);
    assert.equal(t.closedAt, NOW);
  });
  it("clears milestones no longer reached when moved back", () => {
    const earlier = at("2026-11-10T05:00:00Z");
    const t = timestampsForStage("CONNECTED", { connectedAt: earlier, walkedInAt: earlier, admittedAt: earlier, closedAt: earlier }, NOW);
    assert.deepEqual(t, { connectedAt: earlier, walkedInAt: null, admittedAt: null, closedAt: null });
  });
  it("losing an enquiry keeps what was reached and closes it", () => {
    const connectedAt = at("2026-11-10T05:00:00Z");
    assert.deepEqual(timestampsForStage("LOST", { ...none, connectedAt }, NOW), { connectedAt, walkedInAt: null, admittedAt: null, closedAt: NOW });
  });
  it("returns only the four timestamps, even when handed a whole record", () => {
    // Regression: callers spread the result into an update, and a stray `stage` from the record
    // once overwrote the LOST being saved.
    const record = { ...none, stage: "WALKED_IN", name: "Someone", id: "x" };
    assert.deepEqual(Object.keys(timestampsForStage("LOST", record, NOW)).sort(), ["admittedAt", "closedAt", "connectedAt", "walkedInAt"]);
    assert.deepEqual(Object.keys(timestampsForStage("CONNECTED", record, NOW)).sort(), ["admittedAt", "closedAt", "connectedAt", "walkedInAt"]);
  });
  it("reopening a lost enquiry clears its closed time", () => {
    assert.equal(timestampsForStage("APPOINTMENT", { ...none, connectedAt: NOW, closedAt: NOW }, NOW).closedAt, null);
  });
});

describe("funnel and cost", () => {
  it("rates are shares of all enquiries", () => {
    assert.deepEqual(funnelRates({ enquiries: 200, connected: 180, walkedIn: 100, admitted: 20 }), { connectedRate: 0.9, walkInRate: 0.5, admissionRate: 0.1 });
  });
  it("no enquiries means no rate, not zero or NaN", () => {
    assert.deepEqual(funnelRates({ enquiries: 0, connected: 0, walkedIn: 0, admitted: 0 }), { connectedRate: null, walkInRate: null, admissionRate: null });
  });
  it("cost per unit is whole rupees, and null when there is nothing to divide by", () => {
    assert.equal(costPer(100_000, 3), 33_333);
    assert.equal(costPer(100_000, 0), null);
  });
  it("achievement needs a target", () => {
    assert.equal(achievement(50, 100), 0.5);
    assert.equal(achievement(50, 0), null);
    assert.equal(achievement(50, null), null);
    assert.equal(achievementTone(null), "neutral");
    assert.equal(achievementTone(0.96), "good");
    assert.equal(achievementTone(0.8), "warn");
    assert.equal(achievementTone(0.5), "crit");
  });
});

describe("responseState", () => {
  const createdAt = at("2026-11-15T03:00:00Z"); // three hours before NOW
  it("flags a new enquiry past its target", () => {
    assert.equal(responseState({ stage: "NEW", createdAt, connectedAt: null }, NOW, 2), "BREACHED");
    assert.equal(responseState({ stage: "NEW", createdAt, connectedAt: null }, NOW, 12), "WITHIN");
  });
  it("an enquiry that has moved on is answered, however long it took", () => {
    assert.equal(responseState({ stage: "CONNECTED", createdAt, connectedAt: NOW }, NOW, 2), "ANSWERED");
    assert.equal(responseState({ stage: "LOST", createdAt, connectedAt: null }, NOW, 2), "ANSWERED");
  });
});

describe("enquiryRef", () => {
  it("carries year, month and a padded running number", () => {
    assert.equal(enquiryRef(2026, 10, 42), "ENQ-2611-00042");
    assert.equal(enquiryRef(2027, 0, 123456), "ENQ-2701-123456");
  });
});

describe("normaliseMobile", () => {
  it("reduces the ways an Indian number is written to one form", () => {
    for (const input of ["9847012345", "+91 98470 12345", "098470-12345", "91 9847012345", "0091 98470 12345", " 98470 12345 "]) {
      assert.equal(normaliseMobile(input), "9847012345", input);
    }
  });
  it("keeps the country code of a number from elsewhere", () => {
    assert.equal(normaliseMobile("+960 777 1234"), "+9607771234");
    assert.equal(normaliseMobile("00968 9123 4567"), "+96891234567");
  });
  it("empty in, null out", () => {
    assert.equal(normaliseMobile(""), null);
    assert.equal(normaliseMobile("  "), null);
    assert.equal(normaliseMobile(null), null);
    assert.equal(normaliseMobile("n/a"), null);
  });
});
