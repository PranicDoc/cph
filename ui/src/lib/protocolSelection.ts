import type { Protocol } from "../hooks/admin/useMasterData";

const LEGACY_PREFIX = "legacy:";

/** A stored protocol name that is not (or not yet) in the catalog, kept so it is not lost on edit. */
export const isLegacyProtocol = (p: Pick<Protocol, "id">): boolean => p.id.startsWith(LEGACY_PREFIX);

/** About how many protocols fit the healing details box on the case PDF. Advice only, never enforced. */
export const PROTOCOLS_ON_PDF = 5;

/** One picked protocol as saved on a case (`healingDetails.protocols`). */
export interface SavedProtocol {
  protocolId?: string | null;
  protocolName: string;
  bookReference?: string | null;
  pgNo?: number | null;
}

/** One picked protocol as sent in a save: the server fills in the name, book and page from the id. */
export type ProtocolPick =
  | { protocolId: string }
  | { protocolName: string; bookReference: string | null; pgNo: number | null };

/** The selection as it is sent: catalog ids, and an older protocol that has none by what is saved of it. */
export const toProtocolPicks = (selected: Protocol[]): ProtocolPick[] =>
  selected.map((p) =>
    isLegacyProtocol(p)
      ? { protocolName: p.name, bookReference: p.sourceBook || null, pgNo: p.pageNumber || null }
      : { protocolId: p.id },
  );

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A saved protocol as a dropdown entry: the catalog entry it was picked from, else one with the same
 * name, book and page, else the saved values themselves (catalog still loading, or entry removed).
 */
function restore(saved: SavedProtocol, catalog: Protocol[], position: number): Protocol {
  const found =
    catalog.find((p) => p.id === saved.protocolId) ??
    catalog.find(
      (p) =>
        sameText(p.name, saved.protocolName) &&
        sameText(p.sourceBook, saved.bookReference ?? "") &&
        p.pageNumber === saved.pgNo,
    );
  return (
    found ?? {
      id: saved.protocolId ?? `${LEGACY_PREFIX}${position}:${saved.protocolName.toLowerCase()}`,
      name: saved.protocolName,
      sourceBook: saved.bookReference ?? "",
      pageNumber: saved.pgNo ?? 0,
      protocolType: "PROTOCOL",
    }
  );
}

/**
 * Rebuilds the protocol selection of a case. A case saved with a protocol list is read from it. Older
 * cases only have the comma-joined `protocolName`: names are matched to the catalog ignoring case and
 * spacing, and a name with no catalog entry (older free-text protocols, or the catalog still loading)
 * is kept as a "legacy" entry rather than dropped: dropping it made the protocol look empty on edit
 * and, on save, erased it.
 */
export function reconstructSelectedProtocols(
  protocolNameCsv: string,
  catalog: Protocol[],
  saved?: SavedProtocol[] | null,
): Protocol[] {
  if (saved?.length) return saved.map((entry, position) => restore(entry, catalog, position));
  const usedIds = new Set<string>();
  const result: Protocol[] = [];
  // Several catalog protocols can share a name (same protocol in different books). The stored CSV
  // only has names, so each repeat of a name takes the next unused catalog entry of that name.
  // A repeat with no catalog entry left (or a repeated legacy name) is a true duplicate and dropped.
  for (const raw of (protocolNameCsv ?? "").split(",")) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const sameName = catalog.filter((p) => p.name.trim().toLowerCase() === key);
    const match = sameName.find((p) => !usedIds.has(p.id));
    if (!match && sameName.length > 0) continue; // every catalog entry of this name is already selected
    const entry: Protocol = match ?? {
      id: LEGACY_PREFIX + key,
      name,
      sourceBook: "",
      pageNumber: 0,
      protocolType: "PROTOCOL",
    };
    if (usedIds.has(entry.id)) continue;
    usedIds.add(entry.id);
    result.push(entry);
  }
  return result;
}
