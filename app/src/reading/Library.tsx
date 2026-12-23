import { readingStats, type Book, type BookSummary, type LearnerReading } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import { localDay } from "../progress/practice-day";
import { strings } from "../strings";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import type { CatalogueBook, ReadingApi } from "./api";
import { epubToBook, fileBookId } from "./epub";
import { problem } from "./problem";

const s = strings.reading;

/** The books imported so far, what was read of them, and ways to get more. */
export function Library(props: { api: ReadingApi; reading: LearnerReading | null; vocabulary: VocabularyState; reviewVocabulary: () => void; open: (id: string) => void }) {
  const { api, reading, vocabulary, reviewVocabulary, open } = props;
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** What the Learner is waiting for. */
  const [busy, setBusy] = useState<"search" | "import" | null>(null);
  // The book read last comes first, then the others as they were added.
  const lastRead = (id: string) => reading?.books[id]?.at ?? "";
  const sorted = books && [...books].sort((a, b) => lastRead(b.id).localeCompare(lastRead(a.id)));
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogueBook[] | null>(null);

  async function refresh() {
    const r = await api.books();
    if (r.kind === "ok") setBooks(r.value);
    else setMessage(problem(r));
  }
  useEffect(() => void refresh(), [api]);

  async function store(book: Book) {
    const saved = await api.saveBook(book);
    if (saved.kind !== "ok") throw new Error(saved.kind === "error" && saved.status === 413 ? s.tooLarge : problem(saved));
    await refresh();
    setMessage(s.imported(book.title));
  }

  async function run(kind: "search" | "import", task: () => Promise<void>) {
    setBusy(kind);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy((now) => (now === kind ? null : now));
    }
  }

  const search = (e: Event) => {
    e.preventDefault();
    void run("search", async () => {
      setResults(null);
      const r = await api.search(query.trim());
      if (r.kind !== "ok") throw new Error(problem(r));
      setResults(r.value);
    });
  };

  const importGutenberg = (b: CatalogueBook) =>
    run("import", async () => {
      const epub = await api.gutenbergEpub(b.gutenbergId);
      if (epub.kind !== "ok") throw new Error(problem(epub));
      await store(epubToBook(epub.value, { id: `gutenberg-${b.gutenbergId}`, source: "gutenberg" }));
    });

  const importFile = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void run("import", async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await store(epubToBook(bytes, { id: await fileBookId(bytes), source: "epub" }));
      input.value = "";
    });
  };

  return (
    <section class="card reading">
      <h2>{s.title}</h2>
      <p class="muted small">{s.intro}</p>
      {message && <p class="notice" role="status">{message}</p>}

      {reading && <Stats reading={reading} />}
      {vocabulary.stats.due > 0 && (
        <div class="actions">
          <button type="button" onClick={reviewVocabulary}>{strings.vocabulary.review(vocabulary.stats.due)}</button>
        </div>
      )}

      <h3>{s.libraryTitle}</h3>
      {sorted === null ? (
        <p aria-busy="true">{s.loading}</p>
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
      {results && results.length === 0 && <p class="muted small">{s.noResults}</p>}
      {results && results.length > 0 && (
        <ul class="results">
          {results.map((r) => (
            <li key={r.gutenbergId}>
              <span>
                <span class="book-title">{r.title}</span>
                <span class="muted small"> {r.authors.map((a) => a.name).join(", ")}</span>
              </span>
              {r.euPublicDomain ? (
                <button type="button" disabled={busy !== null} onClick={() => void importGutenberg(r)}>{s.import}</button>
              ) : (
                <span class="muted small">{s.notFreeInEu}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <label class="field">
        <span>{s.importFile}</span>
        <input type="file" accept=".epub,application/epub+zip" disabled={busy === "import"} onChange={importFile} />
      </label>
      <p class="muted small">
        {s.standardEbooks}{" "}
        <a href="https://standardebooks.org/ebooks" target="_blank" rel="noopener noreferrer">standardebooks.org</a>
      </p>
      {busy === "import" && <p aria-busy="true" class="muted small">{s.working}</p>}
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
