// The BookCatalogue adapter: downloading a book's EPUB from Project Gutenberg,
// which the app cannot do itself. The app searches its own list of the books.

export interface BookCatalogue {
  /** The book's EPUB, or null if Gutenberg has none. */
  epub(gutenbergId: number): Promise<ArrayBuffer | null>;
}

/** The app waits a little longer than this, so it is told why. */
export const CATALOGUE_DEADLINE_MS = 80_000;

/** Largest EPUB passed on to the app. */
export const MAX_EPUB_BYTES = 15 * 1024 * 1024;

export function createGutenbergCatalogue(fetchFn: typeof fetch = fetch): BookCatalogue {
  return {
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
