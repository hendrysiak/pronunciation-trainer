import { gutenbergSearch, readGutenbergCatalogue, type CatalogueBook } from "@pronunciation-trainer/core";
import bundledUrl from "../../../content/gutenberg-catalogue.v1.json?url";

/**
 * Where the list of books is looked for, in order, and how long to wait for it
 * (it is about 1.7 MB as sent): the one renewed every month by
 * .github/workflows/gutenberg-catalogue.yml, then the one released with the app.
 */
const SOURCES = [
  { url: "https://raw.githubusercontent.com/hendrysiak/pronunciation-trainer/gutenberg-catalogue/gutenberg-catalogue.v1.json", waitMs: 20_000 },
  { url: bundledUrl, waitMs: 60_000 },
];

/** A search of Project Gutenberg's books. The list is loaded at the first search and kept; a failed load is tried again next time. */
export function catalogueSearch(fetchFn: typeof fetch = (...args) => fetch(...args), sources: readonly { url: string; waitMs: number }[] = SOURCES) {
  let loading: Promise<((query: string) => CatalogueBook[]) | null> | null = null;
  async function load() {
    for (const { url, waitMs } of sources) {
      try {
        const res = await fetchFn(url, { signal: AbortSignal.timeout(waitMs) });
        const catalogue = res.ok ? readGutenbergCatalogue(await res.json()) : null;
        if (catalogue) return gutenbergSearch(catalogue, new Date());
        console.warn("reading: no catalogue at", url, res.status);
      } catch (error) {
        console.warn("reading: catalogue not loaded from", url, String(error));
      }
    }
    return null;
  }
  /** Null when the list of books could not be loaded. */
  return async (query: string): Promise<CatalogueBook[] | null> => {
    loading ??= load();
    const search = await loading;
    if (!search) loading = null;
    return search && search(query);
  };
}

export const searchCatalogue = catalogueSearch();
