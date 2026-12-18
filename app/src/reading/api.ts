import type { Book, BookSummary, SegmentAudio } from "@pronunciation-trainer/core";

/** Search result from the Worker (Gutenberg through Gutendex). */
export interface CatalogueBook {
  gutenbergId: number;
  title: string;
  authors: { name: string; deathYear: number | null }[];
  euPublicDomain: boolean;
  downloads: number;
}

export type ApiResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  | { kind: "not-found" }
  | { kind: "error"; status: number; error: string | null };

type Fetch = typeof fetch;

/** The Reading Room endpoints of the Worker. Every call carries the Access cookie. */
export function readingApi(apiUrl: string, fetchFn: Fetch = (...args) => fetch(...args)) {
  const base = apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`;

  async function call(path: string, init: RequestInit = {}): Promise<ApiResult<Response>> {
    let res: Response;
    try {
      res = await fetchFn(new URL(path, base), { credentials: "include", ...init });
    } catch {
      return { kind: "unreachable" };
    }
    if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
    if (res.status === 404) return { kind: "not-found" };
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return { kind: "error", status: res.status, error: typeof body?.error === "string" ? body.error : null };
    }
    return { kind: "ok", value: res };
  }

  async function getJson<T>(path: string, pick: (body: Record<string, unknown>) => T | undefined, init?: RequestInit): Promise<ApiResult<T>> {
    const res = await call(path, { headers: { Accept: "application/json" }, ...init });
    if (res.kind !== "ok") return res;
    const body = (await res.value.json().catch(() => null)) as Record<string, unknown> | null;
    const value = body ? pick(body) : undefined;
    return value === undefined ? { kind: "error", status: res.value.status, error: "unreadable" } : { kind: "ok", value };
  }

  const sendJson = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return {
    search: (q: string) =>
      getJson(`reading/search?q=${encodeURIComponent(q)}`, (b) => (Array.isArray(b.results) ? (b.results as CatalogueBook[]) : undefined)),
    async gutenbergEpub(id: number): Promise<ApiResult<Uint8Array>> {
      const res = await call(`reading/gutenberg/${id}/epub`);
      return res.kind === "ok" ? { kind: "ok", value: new Uint8Array(await res.value.arrayBuffer()) } : res;
    },
    books: () => getJson("reading/books", (b) => (Array.isArray(b.books) ? (b.books as BookSummary[]) : undefined)),
    saveBook: (book: Book) =>
      getJson("reading/books", (b) => (typeof b.book === "object" && b.book !== null ? (b.book as BookSummary) : undefined), sendJson("POST", book)),
    book: (id: string) =>
      getJson(`reading/books/${encodeURIComponent(id)}`, (b) => (typeof b.book === "object" && b.book !== null ? (b.book as Book) : undefined)),
    audio: (id: string, chapter: number, segment: number) =>
      getJson(`reading/books/${encodeURIComponent(id)}/audio/${chapter}/${segment}`, (b) =>
        typeof b.audio === "string" && Array.isArray(b.words) ? (b as unknown as SegmentAudio) : undefined,
      ),
    saveAudio: (id: string, chapter: number, segment: number, audio: SegmentAudio) =>
      getJson(`reading/books/${encodeURIComponent(id)}/audio/${chapter}/${segment}`, () => true, sendJson("PUT", audio)),
  };
}

export type ReadingApi = ReturnType<typeof readingApi>;
