import { describe, it, expect } from "vitest";
import { reconstructSelectedProtocols, isLegacyProtocol, protocolBooks } from "./protocolSelection";
import type { Protocol } from "../hooks/admin/useMasterData";

const catalog: Protocol[] = [
  { id: "p1", name: "Toothache", sourceBook: "Advanced Pranic Healing", pageNumber: 76, protocolType: "PROTOCOL" },
  { id: "p2", name: "Migraine", sourceBook: "Advanced Pranic Healing", pageNumber: 80, protocolType: "PROTOCOL" },
];

describe("reconstructSelectedProtocols", () => {
  it("picks catalog protocols by name, in the stored order", () => {
    expect(reconstructSelectedProtocols("Migraine, Toothache", catalog).map((p) => p.id)).toEqual(["p2", "p1"]);
  });

  it("matches ignoring case and extra spaces", () => {
    expect(reconstructSelectedProtocols("  toothache ", catalog).map((p) => p.id)).toEqual(["p1"]);
  });

  it("keeps a stored name that is not in the catalog (e.g. 'Headache') so it still shows when the case is edited", () => {
    const result = reconstructSelectedProtocols("Headache", catalog);

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Headache");
    expect(isLegacyProtocol(result[0])).toBe(true);
  });

  it("mixes matched and unmatched names, keeping the order and dropping duplicates", () => {
    const result = reconstructSelectedProtocols("Headache, Toothache, headache", catalog);

    expect(result.map((p) => p.name)).toEqual(["Headache", "Toothache"]);
    expect(isLegacyProtocol(result[1])).toBe(false);
  });

  it("with the catalog not loaded yet every name is kept, so nothing is lost before it arrives", () => {
    expect(reconstructSelectedProtocols("Toothache", []).map((p) => p.name)).toEqual(["Toothache"]);
  });

  it("keeps two catalog protocols that share a name but come from different books", () => {
    const twin: Protocol[] = [
      { id: "a", name: "Migraine", sourceBook: "Book A", pageNumber: 1, protocolType: "PROTOCOL" },
      { id: "b", name: "Migraine", sourceBook: "Book B", pageNumber: 2, protocolType: "PROTOCOL" },
    ];

    expect(reconstructSelectedProtocols("Migraine, Migraine", twin).map((p) => p.id)).toEqual(["a", "b"]);
    expect(reconstructSelectedProtocols("Migraine", twin).map((p) => p.id)).toEqual(["a"]);
    expect(reconstructSelectedProtocols("Migraine, Migraine, Migraine", twin).map((p) => p.id)).toEqual(["a", "b"]);
    expect(reconstructSelectedProtocols("Toothache, Toothache", catalog).map((p) => p.id)).toEqual(["p1"]);
  });

  it("nothing stored means nothing selected", () => {
    expect(reconstructSelectedProtocols("", catalog)).toEqual([]);
    expect(reconstructSelectedProtocols(" , ", catalog)).toEqual([]);
  });

  it("a real catalog protocol is never reported as legacy", () => {
    expect(isLegacyProtocol(catalog[0])).toBe(false);
  });
});

describe("books of the selected protocols", () => {
  const nl = String.fromCharCode(10);
  const both: Protocol[] = [
    { id: "b1", name: "Headache", sourceBook: "The Ancient Science and Art of Pranic Healing", pageNumber: 12, protocolType: "PROTOCOL" },
    { id: "a1", name: "Headache", sourceBook: "Advanced Pranic Healing", pageNumber: 90, protocolType: "PROTOCOL" },
  ];
  const old: Protocol = { id: "legacy:fever", name: "Fever", sourceBook: "", pageNumber: 0, protocolType: "PROTOCOL" };

  it("saves one book per protocol, in order, with an empty line for a protocol without one", () => {
    expect(protocolBooks([both[1], old, both[0]])).toBe(
      ["Advanced Pranic Healing", "", "The Ancient Science and Art of Pranic Healing"].join(nl),
    );
  });

  it("keeps what was saved before when no selected protocol has a book, and clears it with no protocols", () => {
    expect(protocolBooks([old], "Basic book, p. 12")).toBe("Basic book, p. 12");
    expect(protocolBooks([], "Basic book, p. 12")).toBe("");
  });

  it("shortens long names rather than overrun the 255 characters the server accepts", () => {
    const many = Array.from({ length: 9 }, () => both[0]);
    const saved = protocolBooks(many);
    expect(saved.length).toBeLessThanOrEqual(255);
    expect(saved.split(nl)).toHaveLength(9);
    expect(saved.split(nl)[8]).toMatch(/^The Ancient.*…$/);
  });

  it("reopens each protocol in the book it was saved with", () => {
    const ids = (books?: string) => reconstructSelectedProtocols("Headache", both, books).map((p) => p.id);
    expect(ids("Advanced Pranic Healing")).toEqual(["a1"]);
    expect(ids("The Ancient Sci…")).toEqual(["b1"]);
    expect(ids("some old note")).toEqual(["b1"]);
    expect(ids(undefined)).toEqual(["b1"]);
    expect(
      reconstructSelectedProtocols("Headache, Headache", both,
        ["Advanced Pranic Healing", "The Ancient Science and Art of Pranic Healing"].join(nl)).map((p) => p.id),
    ).toEqual(["a1", "b1"]);
  });
});
