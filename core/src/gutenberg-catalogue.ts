// Searching the English books of Project Gutenberg in a file the app carries
// (content/gutenberg-catalogue.v1.json): no server has to answer.
import { euPublicDomain } from "./reading";

export interface GutenbergCatalogue {
  /** Name as printed in the catalogue, `Doyle, Arthur Conan`, and year of death if known. */
  authors: [name: string, deathYear: number | null][];
  /** Oldest entry first; authors are positions in `authors`; heroes are its well-known characters. */
  books: [gutenbergId: number, title: string, authors: number[], heroes?: string][];
}

export interface CatalogueBook {
  gutenbergId: number;
  title: string;
  authors: string[];
  /** Free in the EU too: every author died more than 70 years ago. */
  euPublicDomain: boolean;
}

/** Checks the parts of the file the search relies on; null if it is something else. */
export function readGutenbergCatalogue(value: unknown): GutenbergCatalogue | null {
  const c = value as Partial<GutenbergCatalogue> | null;
  return typeof c === "object" && c !== null && Array.isArray(c.authors) && Array.isArray(c.books) && c.books.length > 0 ? (c as GutenbergCatalogue) : null;
}

/** Lower case without accents and punctuation, a space before every word. */
function plain(text: string): string {
  const words = text.normalize("NFD").replace(/[\p{M}'’]/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words ? ` ${words.join(" ")}` : "";
}

/**
 * A search by title, author or hero. Every word of the query must begin a word
 * of the book. Books called exactly that come first, then those with the query
 * in the title, by the author, and with the hero; among equals, the ones that
 * can be imported, then the oldest entries, which are mostly the classics.
 */
export function gutenbergSearch(catalogue: GutenbergCatalogue, now: Date): (query: string) => CatalogueBook[] {
  const authors = catalogue.authors.map(([name, death]) => ({ name, text: plain(name), free: euPublicDomain(death, now) }));
  const books = catalogue.books.map(([id, title, by, heroes = ""]) => {
    const inTitle = plain(title);
    const withAuthors = inTitle + by.map((a) => authors[a]!.text).join("");
    return { id, title, by, name: plain(title.split(/[:;(]/)[0]!), inTitle, withAuthors, all: withAuthors + plain(heroes), free: by.length > 0 && by.every((a) => authors[a]!.free) };
  });
  return (query) => {
    const wanted = plain(query);
    if (!wanted) return [];
    const words = wanted.trim().split(" ").map((w) => ` ${w}`);
    const found = (text: string) => words.every((w) => text.includes(w));
    return books
      .filter((b) => found(b.all))
      .map((b) => ({ b, rank: b.name === wanted ? 0 : found(b.inTitle) ? 1 : found(b.withAuthors) ? 2 : 3 }))
      .sort((x, y) => x.rank - y.rank || Number(y.b.free) - Number(x.b.free) || x.b.id - y.b.id)
      .map(({ b }) => ({ gutenbergId: b.id, title: b.title, authors: b.by.map((a) => authors[a]!.name), euPublicDomain: b.free }));
  };
}
