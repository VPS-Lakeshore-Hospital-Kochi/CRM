import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dateInputValue, dateTimeInputValue, daysBetween, fmtDate, fmtRelativeDay, istDate, lastMonths, monthKey, parseDateInput, parseMonthKey, startOfDay, startOfMonth } from "@/lib/dates";

// The server may run in any zone; these must hold in all of them. 18:45 UTC on the 30th is
// 00:15 on the 1st in Kochi — the moment a UTC-minded "this month" goes wrong.
const LATE = new Date("2026-11-30T18:45:00Z");

describe("IST calendar", () => {
  it("a late-evening UTC instant already belongs to the next IST day and month", () => {
    assert.equal(monthKey(LATE), "2026-12");
    assert.equal(startOfMonth(LATE).toISOString(), "2026-11-30T18:30:00.000Z");
    assert.equal(startOfDay(LATE).toISOString(), "2026-11-30T18:30:00.000Z");
    assert.equal(fmtDate(LATE), "1 Dec 2026");
  });
  it("month arithmetic rolls over years", () => {
    assert.equal(monthKey(startOfMonth(LATE, 1)), "2027-01");
    assert.equal(monthKey(startOfMonth(LATE, -12)), "2025-12");
    assert.deepEqual(lastMonths(LATE, 3).map(monthKey), ["2026-10", "2026-11", "2026-12"]);
  });
  it("istDate is the instant of an IST wall-clock time", () => {
    assert.equal(istDate(2026, 10, 14, 9, 30).toISOString(), "2026-11-14T04:00:00.000Z");
  });
  it("days between counts IST calendar days, not 24-hour spans", () => {
    const beforeMidnight = new Date("2026-11-14T18:00:00Z"); // 23:30 IST on the 14th
    const afterMidnight = new Date("2026-11-14T19:00:00Z"); // 00:30 IST on the 15th
    assert.equal(daysBetween(beforeMidnight, afterMidnight), 1);
    assert.equal(fmtRelativeDay(beforeMidnight, afterMidnight), "yesterday");
    assert.equal(fmtRelativeDay(afterMidnight, afterMidnight), "today");
    assert.equal(fmtRelativeDay(new Date("2026-11-20T06:00:00Z"), afterMidnight), "in 5 days");
    assert.equal(fmtRelativeDay(null, afterMidnight), "—");
  });
});

describe("form dates", () => {
  it("what a person types is read as IST, and round-trips", () => {
    const day = parseDateInput("2026-12-05")!;
    assert.equal(day.toISOString(), "2026-12-04T18:30:00.000Z");
    assert.equal(dateInputValue(day), "2026-12-05");
    const moment = parseDateInput("2026-12-05T10:30")!;
    assert.equal(moment.toISOString(), "2026-12-05T05:00:00.000Z");
    assert.equal(dateTimeInputValue(moment), "2026-12-05T10:30");
  });
  it("rejects what is not a date", () => {
    assert.equal(parseDateInput(""), null);
    assert.equal(parseDateInput(null), null);
    assert.equal(parseDateInput("next week"), null);
    assert.equal(dateInputValue(null), "");
  });
  it("month keys", () => {
    assert.equal(parseMonthKey("2026-11")!.toISOString(), "2026-10-31T18:30:00.000Z");
    assert.equal(parseMonthKey("2026-13"), null);
    assert.equal(parseMonthKey("nov"), null);
    assert.equal(parseMonthKey(undefined), null);
  });
});
