import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCsv } from "@/lib/csv";
import { accountKey, doctorKeys, planImport, type ImportRefs } from "@/lib/import-plan";
import { npsBand, npsOf } from "@/lib/metrics";

describe("parseCsv", () => {
  it("reads plain rows, trimming cells and dropping empty lines", () => {
    assert.deepEqual(parseCsv("Name, Town\r\nAsha ,Aluva\r\n\r\n,,\r\nBiju,Pala"), [["Name", "Town"], ["Asha", "Aluva"], ["Biju", "Pala"]]);
  });
  it("handles quoted commas, quotes and line breaks", () => {
    assert.deepEqual(parseCsv('Name,Note\n"Nair, Asha","said ""call later""\nafter 5"'), [["Name", "Note"], ["Nair, Asha", 'said "call later"\nafter 5']]);
  });
  it("drops the byte-order mark Excel writes", () => {
    assert.deepEqual(parseCsv("﻿Name\nAsha"), [["Name"], ["Asha"]]);
  });
  it("a last line without a newline still counts", () => {
    assert.equal(parseCsv("a,b\n1,2").length, 2);
    assert.equal(parseCsv("a,b\n1,2\n").length, 2);
    assert.deepEqual(parseCsv(""), []);
  });
});

const refs = (existing: string[] = []): ImportRefs => ({
  specialties: [{ id: "s-cardio", name: "Cardiology & CTVS" }],
  territories: [{ id: "t-aluva", name: "Aluva – Angamaly" }],
  users: [{ id: "u-1", email: "exec@example.org" }],
  accounts: [{ id: "a-1", name: "Thanal Clinic, Aluva" }],
  existing: new Set(existing),
});

describe("planImport: doctors", () => {
  it("maps headers by name or alias, in any order and case", () => {
    const plan = planImport("doctors", parseCsv("CITY,doctor name,Contact No,Specialty,HQ,Hospital,Executive\nAluva,Asha Nair,+91 98470 12345,cardiology & ctvs,Aluva – Angamaly,thanal clinic, aluva,exec@example.org".replace("thanal clinic, aluva", '"thanal clinic, aluva"')), refs());
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(plan.rows[0].data, {
      name: "Dr. Asha Nair", qualification: null, specialtyId: "s-cardio", accountId: "a-1", city: "Aluva", territoryId: "t-aluva", mobile: "9847012345", email: null, registrationNo: null, ownerId: "u-1",
    });
  });
  it("does not double the title", () => {
    const plan = planImport("doctors", [["Name"], ["dr asha nair"], ["Dr.Biju Paul"], ["Drishya Menon"]], refs());
    assert.deepEqual(plan.rows.map((r) => r.data.name), ["Dr. asha nair", "Dr. Biju Paul", "Dr. Drishya Menon"]);
  });
  it("reports unreadable rows with their line number and reason, and imports the rest", () => {
    const plan = planImport("doctors", [["Name", "Speciality", "Mobile", "Email"], ["", "", "", ""].map(() => ""), ["Asha", "Astrology", "12", "not-an-email"], ["Biju", "", "", ""]], refs());
    assert.equal(plan.rows.length, 1);
    assert.equal(plan.rows[0].line, 4);
    assert.deepEqual(plan.errors.map((e) => e.line), [2, 3]);
    assert.match(plan.errors[1].message, /Speciality “Astrology” is not in the CRM/);
    assert.match(plan.errors[1].message, /Mobile “12” is not a phone number/);
    assert.match(plan.errors[1].message, /Email “not-an-email” is not valid/);
  });
  it("skips a doctor already in the CRM, by mobile or by name and town", () => {
    const existing = [...doctorKeys({ name: "Dr. Asha Nair", mobile: "9847012345", city: "Aluva" })];
    const plan = planImport("doctors", [["Name", "Town", "Mobile"], ["Asha Nair", "Aluva", ""], ["A. Nair", "Kochi", "098470 12345"], ["Asha Nair", "Pala", ""]], refs(existing));
    assert.equal(plan.skipped.length, 2);
    assert.deepEqual(plan.rows.map((r) => r.data.city), ["Pala"]); // same name, another town: a different doctor
  });
  it("skips a repeat within the same file", () => {
    const plan = planImport("doctors", [["Name", "Town"], ["Asha Nair", "Aluva"], ["Dr. Asha Nair", "aluva"]], refs());
    assert.equal(plan.rows.length, 1);
    assert.match(plan.skipped[0].reason, /appears earlier in this file/);
  });
  it("warns, but still imports, when the clinic is unknown", () => {
    const plan = planImport("doctors", [["Name", "Clinic"], ["Asha", "Unknown Clinic"]], refs());
    assert.equal(plan.rows.length, 1);
    assert.equal(plan.rows[0].data.accountId, null);
    assert.match(plan.warnings[0].message, /No account named/);
  });
  it("needs a Name column, and says so", () => {
    const plan = planImport("doctors", [["Town"], ["Aluva"]], refs());
    assert.equal(plan.rows.length, 0);
    assert.match(plan.errors[0].message, /no Name column/);
  });
  it("notes columns it does not use", () => {
    assert.match(planImport("doctors", [["Name", "Birthday"], ["Asha", "1 Jan"]], refs()).warnings[0].message, /Columns ignored: Birthday/);
  });
});

describe("planImport: accounts", () => {
  it("reads the type by its label and sets the vertical from it", () => {
    const plan = planImport("accounts", [["Client", "Type", "Employees", "Status"], ["Acme Shipping", "tpa", "", ""], ["Kayal Labs", "Corporate", "1,800", "Active"], ["Island Care", "Medical-travel facilitator", "", ""]], refs());
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(plan.rows.map((r) => [r.data.type, r.data.vertical, r.data.status, r.data.employeeCount]), [["TPA", "CORPORATE", "PROSPECT", null], ["CORPORATE", "CORPORATE", "ACTIVE", 1800], ["MVT_FACILITATOR", "INTERNATIONAL", "PROSPECT", null]]);
  });
  it("rejects an unknown type or a fractional headcount", () => {
    const plan = planImport("accounts", [["Name", "Type", "Employees"], ["A", "Spaceship", ""], ["B", "Bank", "12.5"]], refs());
    assert.equal(plan.rows.length, 0);
    assert.equal(plan.errors.length, 2);
  });
  it("skips an account whose name is already there, whatever the case", () => {
    const plan = planImport("accounts", [["Name", "Type"], ["ACME  shipping", "Corporate"]], refs([accountKey("Acme Shipping")]));
    assert.equal(plan.rows.length, 0);
    assert.equal(plan.skipped.length, 1);
  });
});

describe("NPS", () => {
  it("bands scores", () => {
    assert.deepEqual([10, 9, 8, 7, 6, 0].map(npsBand), ["PROMOTER", "PROMOTER", "PASSIVE", "PASSIVE", "DETRACTOR", "DETRACTOR"]);
  });
  it("is promoters minus detractors, as a share of all responses", () => {
    assert.deepEqual(npsOf([10, 9, 9, 8, 7, 6, 3, 10, 10, 2]), { responses: 10, promoters: 5, passives: 2, detractors: 3, score: 20 });
    assert.equal(npsOf([0, 1, 2]).score, -100);
    assert.equal(npsOf([]).score, null);
  });
});
