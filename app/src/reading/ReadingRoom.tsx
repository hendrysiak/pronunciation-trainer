import {
  audioSegments,
  AZURE_F0_TTS_MONTHLY_CHARACTERS,
  chapterCharacters,
  locate,
  segmentForParagraph,
  wordAt,
  type AudioSegment,
  type Book,
  type BookSummary,
  type SegmentAudio,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { TokenSource } from "../scoring/azure-token";
import { strings } from "../strings";
import { readingApi, type ApiResult, type CatalogueBook, type ReadingApi } from "./api";
import { epubToBook, fileBookId } from "./epub";
import { audioUrl, synthesize } from "./tts";

const s = strings.reading;

/** The Reading Room: a library of imported books and a reader with TTS audio. */
export function ReadingRoom(props: { apiUrl: string; signIn: string; tokens: TokenSource; /** Told when a book is opened and closed. */ onReading: (open: boolean) => void }) {
  const api = useMemo(() => readingApi(props.apiUrl), [props.apiUrl]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    props.onReading(open !== null);
    return () => props.onReading(false);
  }, [open]);
  return open ? (
    <Reader api={api} id={open} tokens={props.tokens} close={() => setOpen(null)} />
  ) : (
    <Library api={api} signIn={props.signIn} open={setOpen} />
  );
}

function problem(result: Exclude<ApiResult<unknown>, { kind: "ok" }>): string {
  switch (result.kind) {
    case "signed-out":
      return s.signedOut;
    case "unreachable":
      return s.unreachable;
    case "not-found":
      return s.notFound;
    case "error":
      return result.error === "storage_not_configured" ? s.notConfigured : s.server(result.status);
  }
}

function Library(props: { api: ReadingApi; signIn: string; open: (id: string) => void }) {
  const { api, open } = props;
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const search = (e: Event) => {
    e.preventDefault();
    void run(async () => {
      const r = await api.search(query.trim());
      if (r.kind !== "ok") throw new Error(problem(r));
      setResults(r.value);
    });
  };

  const importGutenberg = (b: CatalogueBook) =>
    run(async () => {
      const epub = await api.gutenbergEpub(b.gutenbergId);
      if (epub.kind !== "ok") throw new Error(problem(epub));
      await store(epubToBook(epub.value, { id: `gutenberg-${b.gutenbergId}`, source: "gutenberg" }));
    });

  const importFile = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void run(async () => {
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

      <h3>{s.libraryTitle}</h3>
      {books === null ? (
        <p aria-busy="true">{s.loading}</p>
      ) : books.length === 0 ? (
        <p class="muted">{s.empty}</p>
      ) : (
        <ul class="books">
          {books.map((b) => (
            <li key={b.id}>
              <button type="button" class="book" onClick={() => open(b.id)}>
                <span class="book-title">{b.title}</span>
                <span class="muted small">
                  {b.author} · {s.chapters(b.chapters)} · {s.words(b.words)}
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
        <button type="submit" disabled={busy || query.trim().length < 2}>{s.search}</button>
      </form>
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
                <button type="button" disabled={busy} onClick={() => void importGutenberg(r)}>{s.import}</button>
              ) : (
                <span class="muted small">{s.notFreeInEu}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <label class="field">
        <span>{s.importFile}</span>
        <input type="file" accept=".epub,application/epub+zip" disabled={busy} onChange={importFile} />
      </label>
      <p class="muted small">
        {s.standardEbooks}{" "}
        <a href="https://standardebooks.org/ebooks" target="_blank" rel="noopener noreferrer">standardebooks.org</a>
      </p>
      {busy && <p aria-busy="true" class="muted small">{s.working}</p>}
    </section>
  );
}

interface Highlight {
  paragraph: number;
  offset: number;
  length: number;
}

function Reader(props: { api: ReadingApi; id: string; tokens: TokenSource; close: () => void }) {
  const { api, id, tokens, close } = props;
  const [book, setBook] = useState<Book | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0);

  useEffect(() => {
    void api.book(id).then((r) => (r.kind === "ok" ? setBook(r.value) : setMessage(problem(r))));
  }, [api, id]);

  // Leaving the reader stops playback.
  useEffect(() => () => stop(), []);

  const chapter = book?.chapters[chapterIndex];
  const segments = useMemo(() => (chapter ? audioSegments(chapter) : []), [chapter]);

  /**
   * Stored audio for a segment, or generated now with Azure and stored for next
   * time. Nothing is generated once playback `mine` has stopped, so pausing
   * never spends the free TTS allowance on audio nobody hears.
   */
  async function segmentAudio(index: number, mine: number): Promise<SegmentAudio> {
    const stored = await api.audio(id, chapterIndex, index);
    if (stored.kind === "ok") return stored.value;
    if (stored.kind !== "not-found") throw new Error(problem(stored));
    if (run.current !== mine) throw new Error("stopped");
    setStatus(s.generating);
    const audio = await synthesize(segments[index]!.text, tokens);
    // Played even if storing fails; it is generated again next time.
    const saved = await api.saveAudio(id, chapterIndex, index, audio);
    if (saved.kind !== "ok") console.warn("reading: audio not stored", saved.kind);
    return audio;
  }

  async function play(from = 0) {
    if (!chapter) return;
    const mine = ++run.current;
    setPlaying(true);
    setMessage(null);
    let next: Promise<SegmentAudio> | null = null;
    try {
      for (let i = from; i < segments.length; i++) {
        setStatus(s.loadingAudio);
        const audio = await (next ?? segmentAudio(i, mine));
        if (run.current !== mine) return;
        // Fetch or generate the next segment while this one plays.
        next = i + 1 < segments.length ? segmentAudio(i + 1, mine) : null;
        next?.catch(() => {});
        setStatus(null);
        await playSegment(audio, segments[i]!, mine);
        if (run.current !== mine) return;
      }
      setHighlight(null);
    } catch (error) {
      if (run.current === mine) setMessage(s.audioFailed((error as Error).message));
    } finally {
      if (run.current === mine) {
        setPlaying(false);
        setStatus(null);
      }
    }
  }

  function playSegment(audio: SegmentAudio, segment: AudioSegment, mine: number): Promise<void> {
    const el = player.current!;
    const url = audioUrl(audio.audio);
    el.src = url;
    return new Promise<void>((resolve, reject) => {
      const done = () => {
        el.ontimeupdate = el.onended = el.onerror = el.onpause = null;
        URL.revokeObjectURL(url);
      };
      el.ontimeupdate = () => {
        if (run.current !== mine || !chapter) return;
        const word = wordAt(audio.words, el.currentTime * 1000);
        if (!word) return;
        const at = locate(segment, word.offset);
        setHighlight({ paragraph: at.paragraph, offset: at.offset, length: word.length });
      };
      el.onended = () => {
        done();
        resolve();
      };
      el.onpause = () => {
        if (el.ended) return;
        done();
        resolve();
      };
      el.onerror = () => {
        done();
        reject(new Error(s.cannotPlay));
      };
      el.play().catch((error: unknown) => {
        done();
        reject(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  function stop() {
    run.current++;
    player.current?.pause();
    setPlaying(false);
    setStatus(null);
  }

  /** Starts reading at the segment that holds a paragraph. */
  function playFrom(paragraph: number) {
    stop();
    void play(segmentForParagraph(segments, paragraph));
  }

  // Keep the word being read in view.
  useEffect(() => {
    document.querySelector(".reader mark")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlight?.paragraph]);

  if (!book || !chapter) {
    return (
      <section class="card reading">
        <button type="button" onClick={close}>{s.back}</button>
        {message ? <p role="alert">{message}</p> : <p aria-busy="true">{s.loading}</p>}
      </section>
    );
  }

  const share = chapterCharacters(chapter) / AZURE_F0_TTS_MONTHLY_CHARACTERS;
  return (
    <section class="card reading reader">
      <div class="reader-head">
        <button type="button" onClick={() => (stop(), close())}>{s.back}</button>
        <span class={`badge level ${book.difficulty}`}>{s.difficulty[book.difficulty]}</span>
      </div>
      <h2>{book.title}</h2>
      <p class="muted small">{book.author}</p>
      <label class="field">
        <span>{s.chapter}</span>
        <select
          value={chapterIndex}
          onChange={(e) => {
            stop();
            setHighlight(null);
            setChapterIndex(Number((e.target as HTMLSelectElement).value));
          }}
        >
          {book.chapters.map((c, i) => (
            <option key={i} value={i}>{c.title}</option>
          ))}
        </select>
      </label>
      <div class="player">
        {playing ? (
          <button type="button" class="primary" onClick={stop}>{s.pause}</button>
        ) : (
          <button type="button" class="primary" onClick={() => void play(highlight ? segmentForParagraph(segments, highlight.paragraph) : 0)}>
            {highlight ? s.resume : s.listen}
          </button>
        )}
        <span class="muted small" aria-live="polite">{status ?? s.ttsShare(share)}</span>
      </div>
      {message && <p class="notice problem" role="alert">{message}</p>}
      <p class="muted small">{s.startHint}</p>
      <audio ref={player} preload="auto" />
      <article lang="en">
        <h3>{chapter.title}</h3>
        {chapter.paragraphs.map((p, i) => (
          <p key={i} onDblClick={() => playFrom(i)}>
            {highlight?.paragraph === i ? (
              <>
                {p.slice(0, highlight.offset)}
                <mark>{p.slice(highlight.offset, highlight.offset + highlight.length)}</mark>
                {p.slice(highlight.offset + highlight.length)}
              </>
            ) : (
              p
            )}
          </p>
        ))}
      </article>
    </section>
  );
}
