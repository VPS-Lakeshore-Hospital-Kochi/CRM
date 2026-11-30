import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, passwordProblem, sha256, verifyPassword } from "@/lib/auth/password";
import { can, capabilitiesOf, worksRecords } from "@/lib/auth/rbac";

describe("roles", () => {
  it("leadership reads everything and changes nothing", () => {
    assert.deepEqual(capabilitiesOf("LEADERSHIP"), ["reports.view"]);
  });
  it("leadership is the only role that does not work records", () => {
    assert.equal(worksRecords("LEADERSHIP"), false);
    for (const role of ["ADMIN", "BD_HEAD", "BD_MANAGER", "BD_EXECUTIVE", "MARKETING_MANAGER", "MARKETING_EXECUTIVE", "ENQUIRY_DESK"] as const) {
      assert.equal(worksRecords(role), true, role);
    }
  });
  it("only an administrator administers", () => {
    for (const role of ["LEADERSHIP", "BD_HEAD", "BD_MANAGER", "BD_EXECUTIVE", "MARKETING_MANAGER", "MARKETING_EXECUTIVE", "ENQUIRY_DESK"] as const) {
      assert.equal(can(role, "admin"), false, role);
    }
    assert.equal(can("ADMIN", "admin"), true);
  });
  it("the enquiry desk works enquiries and nothing else", () => {
    assert.deepEqual(capabilitiesOf("ENQUIRY_DESK"), ["enquiries.write"]);
  });
  it("marketing does not edit the BD network, and BD does not edit campaigns", () => {
    assert.equal(can("MARKETING_MANAGER", "network.write"), false);
    assert.equal(can("MARKETING_EXECUTIVE", "tieups.write"), false);
    assert.equal(can("BD_MANAGER", "campaigns.write"), false);
    assert.equal(can("BD_EXECUTIVE", "campaigns.write"), false);
  });
  it("executives do not sign off agreements or see reports", () => {
    assert.equal(can("BD_EXECUTIVE", "agreements.write"), false);
    assert.equal(can("BD_EXECUTIVE", "reports.view"), false);
    assert.equal(can("BD_MANAGER", "agreements.write"), true);
  });
  it("targets are set by heads and the marketing manager", () => {
    assert.equal(can("BD_HEAD", "targets.write"), true);
    assert.equal(can("MARKETING_MANAGER", "targets.write"), true);
    assert.equal(can("BD_MANAGER", "targets.write"), false);
  });
});

describe("passwords", () => {
  it("a hash verifies its own password and nothing else", async () => {
    const hash = await hashPassword("correct horse battery");
    assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    assert.equal(await verifyPassword("correct horse battery", hash), true);
    assert.equal(await verifyPassword("correct horse batterz", hash), false);
  });
  it("the same password hashes differently each time", async () => {
    assert.notEqual(await hashPassword("same-password-1"), await hashPassword("same-password-1"));
  });
  it("a malformed stored value never verifies", async () => {
    assert.equal(await verifyPassword("anything", ""), false);
    assert.equal(await verifyPassword("anything", "plain$text"), false);
  });
  it("short passwords are refused", () => {
    assert.equal(passwordProblem("short"), "Use at least 10 characters.");
    assert.equal(passwordProblem("long enough now"), null);
  });
  it("token hashes are stable", () => {
    assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
