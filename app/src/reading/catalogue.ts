import { gutenbergSearch, readGutenbergCatalogue, type CatalogueBook } from "@pronunciation-trainer/core";
import catalogueUrl from "../../../content/gutenberg-catalogue.v1.json?url";

/** About 1.7 MB as sent. */
const WAIT_MS = 60_000;

/** A search of Project Gutenberg's books. The file with them is loaded at the first search and kept; a failed load is tried again next time. */
export function catalogueSearch(fetchFn: typeof fetch = (...args) => fetch(...args), url: string = catalogueUrl) {
  let loading: Promise<(query: string) => CatalogueBook[]> | null = null;
  async function load() {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(WAIT_MS) });
    const catalogue = res.ok ? readGutenbergCatalogue(await res.json()) : null;
    if (!catalogue) throw new Error(`catalogue: HTTP ${res.status}`);
    return gutenbergSearch(catalogue, new Date());
  }
  /** Null when the list of books could not be loaded. */
  return async (query: string): Promise<CatalogueBook[] | null> => {
    loading ??= load();
    try {
      return (await loading)(query);
    } catch (error) {
      console.warn("reading: catalogue not loaded", String(error));
      loading = null;
      return null;
    }
  };
}

export const searchCatalogue = catalogueSearch();
