import {
  parseBook,
  parseSegmentAudio,
  summarizeBook,
  type Book,
  type BookSummary,
  type CheckAnswers,
  type CheckAnswersResponse,
  type LearnerReading,
  type NarratedChapter,
  type NarratorRequest,
  type NarratorResponse,
  type QuestionsResponse,
  type ReadingReport,
  type Recording,
  type SegmentAudio,
  type SentenceRequest,
  type SentenceTranslation,
  type TranslationRequest,
  type TranslationResponse,
} from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult as Answer } from "../api";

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
  /** No full answer in time. */
  | { kind: "timeout" }
  | { kind: "not-found" }
  | { kind: "error"; status: number; error: string | null };

type Fetch = typeof fetch;

/** How long the app waits for a whole answer. */
const WAIT_MS = 45_000;
/** For Gutenberg's catalogue and books: a little longer than the server waits (CATALOGUE_DEADLINE_MS). */
const CATALOGUE_WAIT_MS = 90_000;
/** For sending a whole book from a phone. */
const UPLOAD_WAIT_MS = 120_000;

/** What went wrong when a request or the reading of its answer threw. */
const failed = (error: unknown): { kind: "timeout" | "unreachable" } => ({ kind: error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "unreachable" });

/** The Reading Room endpoints of the Worker for books, audio and narrators. Every call carries the Access cookie. */
export function readingApi(apiUrl: string, fetchFn: Fetch = (...args) => fetch(...args)) {
  const base = apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`;

  async function call(path: string, init: RequestInit = {}): Promise<ApiResult<Response>> {
    let res: Response;
    try {
      res = await fetchFn(new URL(path, base), { credentials: "include", signal: AbortSignal.timeout(WAIT_MS), ...init });
    } catch (error) {
      return failed(error);
    }
    if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
    if (res.status === 404) return { kind: "not-found" };
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return { kind: "error", status: res.status, error: typeof body?.error === "string" ? body.error : null };
    }
    return { kind: "ok", value: res };
  }

  /** `pick` gives undefined, or throws, when the answer is not what was asked for. */
  async function getJson<T>(path: string, pick: (body: Record<string, unknown>) => T | undefined, init?: RequestInit): Promise<ApiResult<T>> {
    const res = await call(path, { headers: { Accept: "application/json" }, ...init });
    if (res.kind !== "ok") return res;
    try {
      const value = pick((await res.value.json()) as Record<string, unknown>);
      if (value !== undefined) return { kind: "ok", value };
    } catch (error) {
      if (error instanceof DOMException) return failed(error);
      // Not JSON, or not in the right form.
    }
    return { kind: "error", status: res.value.status, error: "unreadable" };
  }

  const waiting = (ms: number): RequestInit => ({ signal: AbortSignal.timeout(ms) });
  const sendJson = (method: string, body: unknown, ms = WAIT_MS): RequestInit => ({
    ...waiting(ms),
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const bookPath = (id: string) => `reading/books/${encodeURIComponent(id)}`;

  return {
    search: (q: string) =>
      getJson(`reading/search?q=${encodeURIComponent(q)}`, (b) => (Array.isArray(b.results) ? (b.results as CatalogueBook[]) : undefined), waiting(CATALOGUE_WAIT_MS)),
    async gutenbergEpub(id: number): Promise<ApiResult<Uint8Array>> {
      const res = await call(`reading/gutenberg/${id}/epub`, waiting(CATALOGUE_WAIT_MS));
      if (res.kind !== "ok") return res;
      try {
        return { kind: "ok", value: new Uint8Array(await res.value.arrayBuffer()) };
      } catch (error) {
        return failed(error);
      }
    },
    books: () => getJson("reading/books", (b) => (Array.isArray(b.books) ? (b.books as BookSummary[]) : undefined)),
    /** Stores the text, then adds the book to the library: the server passes the text on unread. */
    async saveBook(book: Book): Promise<ApiResult<BookSummary>> {
      const stored = await getJson(bookPath(book.id), () => true, sendJson("PUT", book, UPLOAD_WAIT_MS));
      if (stored.kind !== "ok") return stored;
      return getJson("reading/books", (b) => (typeof b.book === "object" && b.book !== null ? (b.book as BookSummary) : undefined), sendJson("POST", summarizeBook(book)));
    },
    book: (id: string) => getJson(bookPath(id), parseBook),
    audio: (id: string, chapter: number, segment: number) => getJson(`${bookPath(id)}/audio/${chapter}/${segment}`, parseSegmentAudio),
    saveAudio: (id: string, chapter: number, segment: number, audio: SegmentAudio) => getJson(`${bookPath(id)}/audio/${chapter}/${segment}`, () => true, sendJson("PUT", audio)),

    /** LibriVox recordings of a book. */
    recordings: (title: string, author: string) =>
      getJson(`reading/narrators?${new URLSearchParams({ title: title.slice(0, 300), author: author.slice(0, 300) })}`, (b) => (Array.isArray(b.recordings) ? (b.recordings as Recording[]) : undefined)),
    recording: (id: number) => getJson(`reading/narrators/${id}`, (b) => (Array.isArray(b.sections) ? (b as unknown as Pick<NarratorRequest, "recording" | "sections">) : undefined)),
    narrator: (id: string) => getJson(`${bookPath(id)}/narrator`, readNarrator),
    /** Has the data repo match these sections of a recording to the book. */
    requestNarrator: (id: string, choice: { recording: number; wanted: number[] }) => getJson(`${bookPath(id)}/narrator`, readNarrator, sendJson("POST", choice)),
    narratedChapter: (id: string, chapter: number) =>
      getJson(`${bookPath(id)}/narrator/${chapter}`, (b) => (Array.isArray(b.parts) ? (b as unknown as NarratedChapter) : undefined)),
  };
}

export type ReadingApi = ReturnType<typeof readingApi>;

const readNarrator = (b: Record<string, unknown>) => ("request" in b && "status" in b ? (b as unknown as NarratorResponse) : undefined);

// ---- What the Learner does with a book ----

const isReading = (value: unknown): value is LearnerReading => {
  const v = value as Partial<LearnerReading> | null | undefined;
  return typeof v === "object" && v !== null && typeof v.books === "object" && typeof v.days === "object" && Array.isArray(v.checks) && typeof v.exercises === "object";
};
const readReading = ({ reading }: Record<string, unknown>) => (isReading(reading) ? reading : null);

/** What the Learner has read so far. */
export function loadReading(apiUrl: string, fetchFn?: Fetch): Promise<Answer<LearnerReading>> {
  return callApi(apiUrl, "GET", "reading/progress", undefined, readReading, fetchFn);
}

/** Adds what was just read. Safe to resend: the server counts a report once. */
export function sendReport(apiUrl: string, report: ReadingReport, fetchFn?: Fetch): Promise<Answer<LearnerReading>> {
  return postJson(apiUrl, "reading/progress", report, readReading, fetchFn);
}

export function translate(apiUrl: string, request: TranslationRequest, fetchFn?: Fetch): Promise<Answer<TranslationResponse>> {
  return postJson(apiUrl, "reading/translate", request, (fields) => (typeof fields.translation === "object" && fields.translation !== null ? (fields as unknown as TranslationResponse) : null), fetchFn);
}

export function translateSentence(apiUrl: string, request: SentenceRequest, fetchFn?: Fetch): Promise<Answer<SentenceTranslation>> {
  return postJson(apiUrl, "reading/translate/sentence", request, ({ translation }) => (typeof translation === "object" && translation !== null ? (translation as SentenceTranslation) : null), fetchFn);
}

export function askQuestions(apiUrl: string, text: string, fetchFn?: Fetch): Promise<Answer<QuestionsResponse>> {
  return postJson(apiUrl, "reading/questions", { text }, (fields) => (Array.isArray(fields.questions) && fields.questions.length > 0 ? (fields as unknown as QuestionsResponse) : null), fetchFn);
}

export function submitCheck(apiUrl: string, check: CheckAnswers, fetchFn?: Fetch): Promise<Answer<CheckAnswersResponse>> {
  return postJson(apiUrl, "reading/checks", check, (fields) => (Array.isArray(fields.results) ? (fields as unknown as CheckAnswersResponse) : null), fetchFn);
}
