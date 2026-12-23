// The BookCatalogue adapter: searching Project Gutenberg through Gutendex and
// downloading a book's EPUB. Standard Ebooks offers search only to its patrons,
// so its EPUBs are downloaded on its site and imported as files.
// https://github.com/garethbjohnson/gutendex
import { euPublicDomain } from "@pronunciation-trainer/core";

export interface CatalogueBook {
  gutenbergId: number;
  title: string;
  authors: { name: string; deathYear: number | null }[];
  /** Free in the EU too: every author died more than 70 years ago. */
  euPublicDomain: boolean;
  downloads: number;
}

export interface BookCatalogue {
  search(query: string): Promise<CatalogueBook[]>;
  /** The book's EPUB, or null if Gutenberg has none. */
  epub(gutenbergId: number): Promise<ArrayBuffer | null>;
}

/**
 * Gutendex answers a search it has seen lately at once, but a new one can take
 * about a minute. The app waits a little longer than this, so it is told why.
 */
export const CATALOGUE_DEADLINE_MS = 80_000;

/** Largest EPUB passed on to the app. */
export const MAX_EPUB_BYTES = 15 * 1024 * 1024;

export function createGutenbergCatalogue(fetchFn: typeof fetch = fetch, now: () => Date = () => new Date()): BookCatalogue {
  const headers = { Accept: "application/json", "User-Agent": "pronunciation-trainer-worker" };
  return {
    async search(query) {
      const url = new URL("https://gutendex.com/books/");
      url.searchParams.set("search", query);
      url.searchParams.set("languages", "en");
      const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(CATALOGUE_DEADLINE_MS) });
      if (!res.ok) throw new Error(`Gutendex search: HTTP ${res.status}`);
      const body = (await res.json()) as { results?: unknown };
      return (Array.isArray(body.results) ? body.results : []).flatMap((raw) => {
        const b = raw as { id?: unknown; title?: unknown; authors?: unknown; download_count?: unknown; formats?: unknown };
        if (typeof b.id !== "number" || typeof b.title !== "string") return [];
        const formats = (typeof b.formats === "object" && b.formats) || {};
        if (!Object.keys(formats).some((k) => k.startsWith("application/epub+zip"))) return [];
        const authors = (Array.isArray(b.authors) ? b.authors : []).map((a: { name?: unknown; death_year?: unknown }) => ({
          name: typeof a.name === "string" ? a.name : "Unknown",
          deathYear: typeof a.death_year === "number" ? a.death_year : null,
        }));
        return [{
          gutenbergId: b.id,
          title: b.title,
          authors,
          euPublicDomain: authors.length > 0 && authors.every((a) => euPublicDomain(a.deathYear, now())),
          downloads: typeof b.download_count === "number" ? b.download_count : 0,
        }];
      });
    },

    async epub(id) {
      const res = await fetchFn(`https://www.gutenberg.org/ebooks/${id}.epub3.images`, {
        headers: { "User-Agent": "pronunciation-trainer-worker" },
        redirect: "follow",
        signal: AbortSignal.timeout(CATALOGUE_DEADLINE_MS),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Gutenberg EPUB ${id}: HTTP ${res.status}`);
      const declared = Number(res.headers.get("Content-Length") ?? "0");
      if (declared > MAX_EPUB_BYTES) throw new Error(`Gutenberg EPUB ${id}: too large`);
      const data = await res.arrayBuffer();
      if (data.byteLength > MAX_EPUB_BYTES) throw new Error(`Gutenberg EPUB ${id}: too large`);
      return data;
    },
  };
}
