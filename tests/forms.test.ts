import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import { f, parseForm } from "@/lib/forms";
import { inr, inrCompact, initials, pct } from "@/lib/format";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

describe("parseForm", () => {
  const schema = z.object({ name: f.text(20), amount: f.optInt, due: f.optDate, urgent: f.bool, ownerId: f.optId, stage: f.oneOf({ NEW: "NEW", LOST: "LOST" } as const) });

  it("treats empty fields as absent, and trims", () => {
    const result = parseForm(schema, form({ name: "  Asha  ", amount: "", due: "", ownerId: "", stage: "NEW" }));
    assert.ok("data" in result);
    assert.deepEqual(result.data, { name: "Asha", amount: null, due: null, urgent: false, ownerId: null, stage: "NEW" });
  });
  it("reads numbers, dates and checkboxes", () => {
    const result = parseForm(schema, form({ name: "Asha", amount: "1500", due: "2026-12-05", urgent: "on", stage: "LOST" }));
    assert.ok("data" in result);
    assert.equal(result.data.amount, 1500);
    assert.equal(result.data.due?.toISOString(), "2026-12-04T18:30:00.000Z");
    assert.equal(result.data.urgent, true);
  });
  it("reports one message per field", () => {
    const result = parseForm(schema, form({ name: "", amount: "-4", stage: "WON" }));
    assert.ok("fail" in result);
    assert.equal(result.fail?.ok, false);
    assert.deepEqual(Object.keys(result.fail!.fieldErrors!).sort(), ["amount", "name", "stage"]);
    assert.equal(result.fail!.fieldErrors!.name, "Required");
    assert.equal(result.fail!.fieldErrors!.amount, "Cannot be negative");
  });
  it("refuses a value outside the allowed list rather than passing it through", () => {
    assert.ok("fail" in parseForm(schema, form({ name: "Asha", stage: "ADMIN" })));
  });
  it("refuses fractions and nonsense where a whole number is expected", () => {
    assert.ok("fail" in parseForm(schema, form({ name: "Asha", stage: "NEW", amount: "12.5" })));
    assert.ok("fail" in parseForm(schema, form({ name: "Asha", stage: "NEW", amount: "lots" })));
  });
});

describe("formatting", () => {
  it("writes rupees the Indian way", () => {
    assert.equal(inr(1234567), "₹12,34,567");
    assert.equal(inr(null), "—");
    assert.equal(inrCompact(4500), "₹4,500");
    assert.equal(inrCompact(120_000), "₹1.2 L");
    assert.equal(inrCompact(34_500_000), "₹3.45 Cr");
    assert.equal(inrCompact(10_000_000), "₹1 Cr");
    assert.equal(inrCompact(undefined), "—");
  });
  it("a share of nothing is a dash", () => {
    assert.equal(pct(1, 3), "33%");
    assert.equal(pct(0, 0), "—");
  });
  it("initials skip titles", () => {
    assert.equal(initials("Dr. Girish Abraham"), "GA");
    assert.equal(initials("Meera"), "M");
  });
});
