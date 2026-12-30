import { readingStats, type Book, type BookSummary, type CatalogueBook, type LearnerReading } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import { localDay } from "../progress/practice-day";
import { strings } from "../strings";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import type { ReadingApi } from "./api";
import { searchCatalogue } from "./catalogue";
import { epubToBook, fileBookId } from "./epub";
import { problem } from "./problem";

const s = strings.reading;
const MAX_RESULTS = 40;

/** Where in the page something is being done: the search, the file field, or a search result by its id. */
type Place = "search" | "file" | number;

/** The books imported so far, what was read of them, and ways to get more. */
export function Library(props: { api: ReadingApi; reading: LearnerReading | null; vocabulary: VocabularyState; reviewVocabulary: () => void; open: (id: string) => void }) {
  const { api, reading, vocabulary, reviewVocabulary, open } = props;
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [unlisted, setUnlisted] = useState<string | null>(null);
  /** How the last thing went, shown where it was done: the page is longer than the screen. */
  const [message, setMessage] = useState<{ at: Place; text: string; failed: boolean } | null>(null);
  /** What the Learner is waiting for. */
  const [busy, setBusy] = useState<Place | null>(null);
  // The book read last comes first, then the others as they were added.
  const lastRead = (id: string) => reading?.books[id]?.at ?? "";
  const sorted = books && [...books].sort((a, b) => lastRead(b.id).localeCompare(lastRead(a.id)));
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogueBook[] | null>(null);

  async function refresh() {
    const r = await api.books();
    setUnlisted(r.kind === "ok" ? null : problem(r));
    if (r.kind === "ok") setBooks(r.value);
  }
  useEffect(() => void refresh(), [api]);

  async function store(book: Book) {
    const saved = await api.saveBook(book);
    if (saved.kind !== "ok") throw new Error(saved.kind === "error" && saved.status === 413 ? s.tooLarge : problem(saved));
    await refresh();
    return s.imported(book.title);
  }

  /** `task` gives what to say when it is done. */
  async function run(at: Place, task: () => Promise<string | null>) {
    setBusy(at);
    setMessage(null);
    try {
      const text = await task();
      if (text) setMessage({ at, text, failed: false });
    } catch (error) {
      setMessage({ at, text: (error as Error).message, failed: true });
    } finally {
      setBusy(null);
    }
  }

  const search = (e: Event) => {
    e.preventDefault();
    void run("search", async () => {
      setResults(null);
      const found = await searchCatalogue(query);
      if (!found) throw new Error(s.catalogueNotLoaded);
      setResults(found);
      return null;
    });
  };

  const importGutenberg = (b: CatalogueBook) =>
    run(b.gutenbergId, async () => {
      const epub = await api.gutenbergEpub(b.gutenbergId);
      if (epub.kind !== "ok") throw new Error(problem(epub));
      return store(epubToBook(epub.value, { id: `gutenberg-${b.gutenbergId}`, source: "gutenberg" }));
    });

  const importFile = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void run("file", async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const done = await store(epubToBook(bytes, { id: await fileBookId(bytes), source: "epub" }));
      input.value = "";
      return done;
    });
  };

  const outcome = (at: Place) => message?.at === at && <p class="notice" role={message.failed ? "alert" : "status"}>{message.text}</p>;

  return (
    <section class="card reading">
      <h2>{s.title}</h2>
      <p class="muted small">{s.intro}</p>

      {reading && <Stats reading={reading} />}
      {vocabulary.stats.due > 0 && (
        <div class="actions">
          <button type="button" onClick={reviewVocabulary}>{strings.vocabulary.review(vocabulary.stats.due)}</button>
        </div>
      )}

      <h3>{s.libraryTitle}</h3>
      {unlisted && <p class="notice" role="alert">{unlisted}</p>}
      {sorted === null ? (
        !unlisted && <p aria-busy="true">{s.loading}</p>
      ) : sorted.length === 0 ? (
        <p class="muted">{s.empty}</p>
      ) : (
        <ul class="books">
          {sorted.map((b) => (
            <li key={b.id}>
              <button type="button" class="book" onClick={() => open(b.id)}>
                <span class="book-title">{b.title}</span>
                <span class="muted small">
                  {b.author} · {s.chapters(b.chapters)} · {s.words(b.words)}
                  {reading?.books[b.id] && ` · ${s.atChapter(reading.books[b.id]!.chapter + 1)}`}
                </span>
                <span class={`badge level ${b.difficulty}`}>{s.difficulty[b.difficulty]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3>{s.findTitle}</h3>
      <form class="search" onSubmit={search}>
        <input
          type="search"
          lang="en"
          aria-label={s.searchLabel}
          placeholder={s.searchPlaceholder}
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
        <button type="submit" disabled={busy !== null || query.trim().length < 2}>{s.search}</button>
      </form>
      {busy === "search" && <p aria-busy="true" class="muted small">{s.searching}</p>}
      {outcome("search")}
      {results && results.length === 0 && <p class="notice" role="status">{s.noResults}</p>}
      {results && results.length > 0 && (
        <ul class="results">
          {results.slice(0, MAX_RESULTS).map((r) => (
            <li key={r.gutenbergId}>
              <span>
                <span class="book-title">{r.title}</span>
                <span class="muted small"> {r.authors.join("; ")}</span>
              </span>
              {r.euPublicDomain ? (
                <button type="button" disabled={busy !== null} onClick={() => void importGutenberg(r)}>{s.import}</button>
              ) : (
                <span class="muted small">{s.notFreeInEu}</span>
              )}
              {busy === r.gutenbergId && <p aria-busy="true" class="muted small">{s.working}</p>}
              {outcome(r.gutenbergId)}
              {message?.at === r.gutenbergId && message.failed && (
                <a class="small" href={`https://www.gutenberg.org/ebooks/${r.gutenbergId}`} target="_blank" rel="noopener noreferrer">{s.openOnGutenberg}</a>
              )}
            </li>
          ))}
        </ul>
      )}
      {results && results.length > MAX_RESULTS && <p class="muted small">{s.moreResults(MAX_RESULTS, results.length)}</p>}

      <label class="field">
        <span>{s.importFile}</span>
        <input type="file" accept=".epub,application/epub+zip" disabled={busy !== null} onChange={importFile} />
      </label>
      {busy === "file" && <p aria-busy="true" class="muted small">{s.working}</p>}
      {outcome("file")}
      <p class="muted small">
        {s.standardEbooks}{" "}
        <a href="https://standardebooks.org/ebooks" target="_blank" rel="noopener noreferrer">standardebooks.org</a>
      </p>
    </section>
  );
}

/** Reading time, words and checks: a habit to see, not a grade. */
function Stats({ reading }: { reading: LearnerReading }) {
  const { week, total, checks } = readingStats(reading, localDay(new Date()));
  if (total.seconds === 0 && checks.count === 0) return null;
  const t = s.stats;
  return (
    <dl class="reading-stats">
      <div>
        <dt>{t.week}</dt>
        <dd>{t.time(week.seconds)}</dd>
        <dd class="muted small">{t.words(week.words)}</dd>
      </div>
      <div>
        <dt>{t.total}</dt>
        <dd>{t.time(total.seconds)}</dd>
        <dd class="muted small">{t.words(total.words)}</dd>
      </div>
      {checks.count > 0 && (
        <div>
          <dt>{t.checks}</dt>
          <dd>{t.right(checks.correct, checks.total)}</dd>
          <dd class="muted small">{t.lastChecks(Math.min(10, checks.count))}</dd>
        </div>
      )}
    </dl>
  );
}
