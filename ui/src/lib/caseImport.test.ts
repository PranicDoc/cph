import { describe, expect, it } from "vitest";
import type { Protocol } from "../hooks/admin/useMasterData";
import { around, failureText, numbersOf, protocolsIn, statusAfterSaving, stepOf, toCheck, withEdits, type ReadValue } from "./caseImport";

const read = (field: string, value: string | null, sure: ReadValue["sure"] = "CLEAR"): ReadValue => ({ field, value, sure, box: null });
const protocol = (id: string, name: string, sourceBook = ""): Protocol => ({ id, name, sourceBook, pageNumber: 1, protocolType: "PROTOCOL" });

describe("caseImport", () => {
  it("counts a changed or confirmed value as checked", () => {
    const values = [read("patient.contact", "90000", "UNSURE"), read("session.1.date", null, "UNSURE")];
    expect(toCheck(withEdits(values, {}))).toHaveLength(2);
    expect(toCheck(withEdits(values, { "patient.contact": "9000000041" }), "patient")).toEqual([]);
    expect(toCheck(withEdits(values, { "patient.contact": "90000" }), "sessions")).toHaveLength(1);
  });

  it("knows the step of every kind of value", () => {
    expect(["patient.contact", "history.diet", "symptom.1", "scan.1.session", "final.text", "closing.continued"].map(stepOf)).toEqual([
      "patient", "patient", "case", "sessions", "sessions", "closing",
    ]);
    expect(stepOf("closing.total")).toBeNull();
  });

  it("leaves out a row the healer emptied", () => {
    const values = [read("session.1.number", "1"), read("session.2.number", "2"), read("session.10.number", "10")];
    expect(numbersOf(withEdits(values, { "session.2.number": "" }), "session")).toEqual([1, 10]);
  });

  it("puts one box around a row", () => {
    const box = (x: number) => ({ page: 6, x, y: 0.2, w: 0.1, h: 0.03 });
    const row = around([box(0.1), null, box(0.4)]);
    expect(row).toMatchObject({ page: 6, x: 0.1, y: 0.2 });
    expect(row?.w).toBeCloseTo(0.4);
    expect(around([null])).toBeNull();
  });

  it("finds printed protocols in the catalog and leaves other numbered lines alone", () => {
    const catalog = [protocol("p1", "Migraine headache", "Advanced Pranic Healing"), protocol("p2", "Self healing")];
    expect(protocolsIn("1. Migraine headache - Advanced Pranic Healing\n2. Self healing\nSwept twice.", catalog)).toEqual({
      ids: ["p1", "p2"],
      rest: "Swept twice.",
    });
    expect(protocolsIn("1. Clean the aura\n2. Rest", catalog)).toEqual({ ids: [], rest: "1. Clean the aura\n2. Rest" });
  });

  it("gives the status the server will", () => {
    const whole = [read("session.1.number", "1"), read("case.protocols", "p1"), read("closing.continued", "no")];
    expect(statusAfterSaving(withEdits(whole, {}))).toBe("CLOSED");
    expect(statusAfterSaving(withEdits(whole, { "closing.continued": "yes" }))).toBe("CONTINUED");
    expect(statusAfterSaving(withEdits(whole, { "case.protocols": "" }))).toBe("ACTIVE");
    expect(statusAfterSaving(withEdits(whole, { "session.1.number": "" }))).toBe("ACTIVE");
  });

  it("has a sentence for a reason it doesn't know", () => {
    expect(failureText("SCANNED")).toContain("scan");
    expect(failureText(null)).toBe(failureText("UNREADABLE"));
  });
});
