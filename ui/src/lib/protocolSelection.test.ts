import { describe, it, expect } from "vitest";
import { reconstructSelectedProtocols, isLegacyProtocol, toProtocolPicks } from "./protocolSelection";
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

describe("the saved protocol list", () => {
  const both: Protocol[] = [
    { id: "b1", name: "Headache", sourceBook: "The Ancient Science and Art of Pranic Healing", pageNumber: 12, protocolType: "PROTOCOL" },
    { id: "a1", name: "Headache", sourceBook: "Advanced Pranic Healing", pageNumber: 90, protocolType: "PROTOCOL" },
  ];
  const old: Protocol = { id: "legacy:fever", name: "Fever", sourceBook: "", pageNumber: 0, protocolType: "PROTOCOL" };

  const saved = (p: Protocol) => ({ protocolId: p.id, protocolName: p.name, bookReference: p.sourceBook, pgNo: p.pageNumber });

  it("sends only the catalog id, and an older unlinked protocol by its name, in the order picked", () => {
    expect(toProtocolPicks([both[1], old])).toEqual([
      { protocolId: "a1" },
      { protocolName: "Fever", bookReference: null, pgNo: null },
    ]);
  });

  it("reopens exactly what was picked, even two of one name or a name with a comma", () => {
    const comma = { protocolName: "Pain, lower back", protocolId: null };
    const result = reconstructSelectedProtocols("ignored", both, [saved(both[1]), saved(both[0]), comma]);

    expect(result.map((p) => p.id).slice(0, 2)).toEqual(["a1", "b1"]);
    expect(result[2].name).toBe("Pain, lower back");
    expect(isLegacyProtocol(result[2])).toBe(true);
  });

  it("finds a re-imported entry by name, book and page", () => {
    const list = [{ protocolId: "gone", protocolName: "headache", bookReference: "Advanced Pranic Healing", pgNo: 90 }];

    expect(reconstructSelectedProtocols("", both, list)[0].id).toBe("a1");
  });

  it("keeps the saved book and page while the catalog is still loading", () => {
    const result = reconstructSelectedProtocols("Headache", [], [saved(both[1])]);

    expect(result[0].sourceBook).toBe("Advanced Pranic Healing");
    expect(toProtocolPicks(result)).toEqual([{ protocolId: "a1" }]);
  });
});
