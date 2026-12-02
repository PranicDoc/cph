import type { Protocol } from "../hooks/admin/useMasterData";
import { TEXT_LIMITS } from "./textLimits";

const LEGACY_PREFIX = "legacy:";

/** A stored protocol name that is not (or not yet) in the catalog, kept so it is not lost on edit. */
export const isLegacyProtocol = (p: Pick<Protocol, "id">): boolean => p.id.startsWith(LEGACY_PREFIX);

/** About how many protocols fit the healing details box on the case PDF. Advice only, never enforced. */
export const PROTOCOLS_ON_PDF = 5;

const SHORTENED = "…";

const isSavedBook = (book: string, saved: string | undefined): boolean => {
  if (!saved) return false;
  const full = book.trim().toLowerCase();
  const wanted = saved.toLowerCase();
  return wanted.endsWith(SHORTENED) ? full.startsWith(wanted.slice(0, -1)) : full === wanted;
};

/**
 * What is stored as the case's `bookReference`: each selected protocol's book on its own line, in the
 * order of the names, for the case PDF. Long book names are shortened when they would not fit the
 * column. With only older free-text protocols there is no book to record, so `previous` is kept.
 */
export function protocolBooks(selected: Protocol[], previous = "", max: number = TEXT_LIMITS.note): string {
  const books = selected.map((p) => (p.sourceBook ?? "").trim());
  if (books.length === 0) return "";
  if (books.every((book) => !book)) return previous;
  const full = books.join("\n");
  if (full.length <= max) return full;
  const each = Math.floor((max - (books.length - 1)) / books.length);
  return books
    .map((book) => (book.length > each ? book.slice(0, each - 1) + SHORTENED : book))
    .join("\n")
    .slice(0, max);
}

/**
 * Rebuilds the protocol selection from the comma-joined `protocolName` stored on the case.
 * Names are matched to the catalog ignoring case and spacing. A name with no catalog entry
 * (older free-text protocols, or the catalog still loading) is kept as a "legacy" entry rather
 * than dropped: dropping it made the protocol look empty on edit and, on save, erased it.
 */
export function reconstructSelectedProtocols(
  protocolNameCsv: string,
  catalog: Protocol[],
  savedBooks?: string,
): Protocol[] {
  const usedIds = new Set<string>();
  const result: Protocol[] = [];
  const books = (savedBooks ?? "").split("\n").map((book) => book.trim());
  const names = (protocolNameCsv ?? "").split(",").map((raw) => raw.trim()).filter(Boolean);
  // Several catalog protocols can share a name (same protocol in different books). Each takes the
  // entry in the book saved for it, else (older cases) the next unused entry of that name.
  // A repeat with no catalog entry left (or a repeated legacy name) is a true duplicate and dropped.
  for (const [index, name] of names.entries()) {
    const key = name.toLowerCase();
    const sameName = catalog.filter((p) => p.name.trim().toLowerCase() === key);
    const unused = sameName.filter((p) => !usedIds.has(p.id));
    const match = unused.find((p) => isSavedBook(p.sourceBook, books[index])) ?? unused[0];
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
