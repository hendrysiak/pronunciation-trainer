import {
  AZURE_F0_TTS_MONTHLY_CHARACTERS,
  chapterCharacters,
  CHECK_AFTER_SECONDS,
  contextOf,
  MIN_CHECK_WORDS,
  sentenceAt,
  shadowSentences,
  textAround,
  textForCheck,
  wordsOf,
  type AudioSegment,
  type Book,
  type NarratedChapter,
  type NarratorResponse,
  type ReadingExercise,
  type SegmentAudio,
  type Span,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { strings } from "../strings";
import type { ReadingApi } from "./api";
import { Check } from "./Check";
import { Narrator, narrationStatus } from "./Narrator";
import { narratorTrack, playTrack, voiceTrack, type Highlight, type Start } from "./player";
import { problem } from "./problem";
import { ReadAloud } from "./ReadAloud";
import type { ReadingRoomProps } from "./ReadingRoom";
import { SentenceSheet } from "./SentenceSheet";
import { Shadowing } from "./Shadowing";
import { Sheet } from "./Sheet";
import { synthesize } from "./tts";
import { wordAtPoint } from "./word-at-point";
import { WordSheet } from "./WordSheet";

const s = strings.reading;
const TICK_MS = 5_000;
/** With no touch, key or scroll for this long and nothing playing, nobody is reading. */
const IDLE_MS = 3 * 60_000;
/** Below the player, which stays at the top. */
const TOP = 70;

/** What lies over the text. */
type Panel =
  | { kind: "word"; paragraph: number; word: Span }
  | { kind: ReadingExercise; paragraph: number }
  | { kind: "check"; text: string }
  | { kind: "narrator" };

type Voice = "azure" | "narrator";

/** What a tap in the text asks about. */
type TapUnit = "word" | "sentence";

/**
 * A book to read and listen to, by the Azure voice or a LibriVox narrator, with
 * the word being said marked. A tapped word, or the sentence around it, is
 * translated, and a paragraph can be read aloud or shadowed. After a chapter, or 20 minutes, a Comprehension
 * Check is offered.
 */
export function Reader(props: ReadingRoomProps & { api: ReadingApi; id: string; close: () => void }) {
  const { api, id, apiUrl, signIn, tokens, scorer, voice, save, state, vocabulary, list, close } = props;
  const { log } = state;
  const [loaded, setLoaded] = useState<Book | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** Null until it is known where the Learner was. */
  const [chapterIndex, setChapterIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [voiceChoice, setVoiceChoice] = useState<Voice>(() => storedVoice(id));
  const [tapUnit, setTapUnit] = useState<TapUnit>(storedTapUnit);
  const [narrator, setNarrator] = useState<NarratorResponse | null>(null);
  const [narration, setNarration] = useState<{ index: number; chapter: NarratedChapter } | null>(null);
  /** 20 minutes since the last check, or since the book was opened. */
  const [checkDue, setCheckDue] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);
  const article = useRef<HTMLElement>(null);
  const run = useRef(0);
  /** The paragraph being read or heard. */
  const place = useRef(0);
  /** The next check asks about the chapter from this paragraph on. */
  const checkFrom = useRef(0);
  const sinceCheck = useRef(0);

  useEffect(() => {
    void api.book(id).then((r) => (r.kind === "ok" ? setLoaded(r.value) : setMessage(problem(r))));
    void api.narrator(id).then((r) => r.kind === "ok" && setNarrator(r.value));
  }, [api, id]);

  // Opens where the Learner was; without the log, at the start.
  useEffect(() => {
    if (!loaded || chapterIndex !== null || state.status === "loading") return;
    const last = state.reading?.books[id];
    const chapter = last && last.chapter < loaded.chapters.length ? last.chapter : 0;
    place.current = last && chapter === last.chapter ? Math.min(last.paragraph, loaded.chapters[chapter]!.paragraphs.length - 1) : 0;
    setChapterIndex(chapter);
  }, [loaded, state.status]);

  const book = chapterIndex === null ? null : loaded;
  const chapter = book?.chapters[chapterIndex!];
  const element = (paragraph: number) => article.current?.querySelector<HTMLElement>(`[data-paragraph="${paragraph}"]`);

  useEffect(() => {
    if (!chapter) return;
    log.at({ book: id, chapter: chapterIndex!, paragraph: place.current });
    if (place.current > 0) element(place.current)?.scrollIntoView({ block: "start" });
  }, [chapter]);

  // Leaving the reader stops playback and reports what was read.
  useEffect(
    () => () => {
      stop();
      log.pause();
    },
    [],
  );

  const narrated = voiceChoice === "narrator" && narration?.index === chapterIndex ? narration!.chapter : null;
  const ready = book && chapterIndex !== null && voiceChoice === "narrator" && narrationStatus(book, chapterIndex, narrator) === "ready";
  useEffect(() => {
    if (!ready || narration?.index === chapterIndex) return;
    let live = true;
    void api.narratedChapter(id, chapterIndex!).then((r) => {
      if (!live) return;
      if (r.kind === "ok") setNarration({ index: chapterIndex!, chapter: r.value });
      else setMessage(problem(r));
    });
    return () => {
      live = false;
    };
  }, [ready, chapterIndex]);

  /**
   * Stored audio for a segment, or generated now with Azure and stored for next
   * time. Nothing is generated once playback has stopped, so pausing never
   * spends the free TTS allowance on audio nobody hears.
   */
  async function segmentAudio(index: number, segment: AudioSegment, wanted: () => boolean): Promise<SegmentAudio> {
    const stored = await api.audio(id, chapterIndex!, index);
    if (stored.kind === "ok") return stored.value;
    if (stored.kind !== "not-found") throw new Error(problem(stored));
    if (!wanted()) throw new Error("stopped");
    setStatus(s.generating);
    const audio = await synthesize(segment.text, tokens);
    // Played even if storing fails; it is generated again next time.
    const saved = await api.saveAudio(id, chapterIndex!, index, audio);
    if (saved.kind !== "ok") console.warn("reading: audio not stored", saved.kind);
    return audio;
  }

  const track = useMemo(() => (chapter ? (narrated ? narratorTrack(narrated) : voiceTrack(chapter, segmentAudio)) : null), [chapter, narrated]);

  async function play(start: Start) {
    if (!chapter || !track) return;
    stop();
    voice.stop();
    const mine = run.current;
    const stopped = () => run.current !== mine;
    setPlaying(true);
    setMessage(null);
    try {
      const finished = await playTrack({
        player: player.current!,
        track,
        start,
        stopped,
        onLoading: (loading) => !stopped() && setStatus(loading ? s.loadingAudio : null),
        onWord(word) {
          // The voice went past these.
          for (let i = place.current; i < word.paragraph; i++) log.passed(i, chapter.paragraphs[i]!);
          place.current = word.paragraph;
          setHighlight(word);
        },
      });
      if (!finished) return;
      log.passed(place.current, chapter.paragraphs[place.current]!);
      setHighlight(null);
    } catch {
      if (!stopped()) setMessage(narrated ? s.narrator.notPlayed : s.audioFailed);
    } finally {
      if (!stopped()) {
        setPlaying(false);
        setStatus(null);
      }
    }
  }

  function stop() {
    run.current++;
    player.current?.pause();
    setPlaying(false);
    setStatus(null);
  }

  function openChapter(index: number) {
    stop();
    setHighlight(null);
    setPanel(null);
    place.current = 0;
    checkFrom.current = 0;
    setChapterIndex(index);
    document.querySelector(".reader")?.scrollIntoView({ block: "start" });
  }

  // Reading time, words and place. Listening counts with the screen off too.
  const busy = useRef(false);
  busy.current = playing;
  useEffect(() => {
    if (!chapter) return;
    let touched = Date.now();
    let last = Date.now();
    const touch = () => void (touched = Date.now());
    const events = ["pointerdown", "keydown", "scroll"] as const;
    for (const e of events) document.addEventListener(e, touch, { capture: true, passive: true });
    const look = () => {
      const now = Date.now();
      const seconds = Math.min(now - last, 2 * TICK_MS) / 1000;
      last = now;
      const visible = document.visibilityState === "visible";
      if (!busy.current && !(visible && now - touched < IDLE_MS)) return;
      if (visible) seen();
      log.at({ book: id, chapter: chapterIndex!, paragraph: place.current });
      log.addSeconds(seconds);
      sinceCheck.current += seconds;
      if (sinceCheck.current >= CHECK_AFTER_SECONDS) setCheckDue(true);
    };
    /** Counts the paragraphs whose end is on the screen; without a voice, the first one there is the place. */
    const seen = () => {
      let first: number | null = null;
      for (const p of article.current?.querySelectorAll<HTMLElement>("[data-paragraph]") ?? []) {
        const { bottom, top } = p.getBoundingClientRect();
        if (bottom < TOP) continue;
        if (top > innerHeight) break;
        const index = Number(p.dataset.paragraph);
        first ??= index;
        if (bottom <= innerHeight && !busy.current) log.passed(index, chapter.paragraphs[index]!);
      }
      if (first !== null && !busy.current) place.current = first;
    };
    const hide = () => {
      if (document.visibilityState === "hidden" && !busy.current) log.pause();
    };
    const timer = setInterval(look, TICK_MS);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
      for (const e of events) document.removeEventListener(e, touch, { capture: true });
    };
  }, [chapter, log]);

  // Keep the word being read in view.
  useEffect(() => {
    const mark = article.current?.querySelector("mark.said");
    if (!mark || !playing) return;
    const { top, bottom } = mark.getBoundingClientRect();
    if (top < TOP || bottom > innerHeight * 0.85) mark.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlight, playing]);
  useEffect(() => {
    if (panel?.kind === "word") article.current?.querySelector("mark.tapped")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [panel, tapUnit]);

  // Text without a mark keeps its element, so a word a moment costs nothing in a long chapter.
  const plain = useMemo(() => chapter?.paragraphs.map((p, i) => <p key={i} data-paragraph={i}>{p}</p>) ?? [], [chapter]);

  if (!book || !chapter || chapterIndex === null) {
    return (
      <section class="card reading">
        <button type="button" onClick={close}>{s.back}</button>
        {message ? <p role="alert">{message}</p> : <p aria-busy="true">{s.loading}</p>}
      </section>
    );
  }

  function tap(e: MouseEvent) {
    // A long press selects text to copy.
    if (!(getSelection()?.isCollapsed ?? true)) return;
    const hit = wordAtPoint(e.clientX, e.clientY);
    if (!hit) return;
    stop();
    setPanel({ kind: "word", ...hit });
  }

  function openCheck(to: number) {
    stop();
    setPanel({ kind: "check", text: textForCheck(chapter!.paragraphs, Math.min(checkFrom.current, to), to) });
    checkFrom.current = Math.min(to + 1, chapter!.paragraphs.length - 1);
    postponeCheck();
  }

  function postponeCheck() {
    sinceCheck.current = 0;
    setCheckDue(false);
  }

  function chooseTapUnit(next: TapUnit) {
    voice.stop();
    setTapUnit(next);
    try {
      localStorage.setItem(TAP_UNIT_KEY, next);
    } catch {
      // No storage: chosen again next time.
    }
  }

  function chooseVoice(next: Voice) {
    stop();
    setVoiceChoice(next);
    storeVoice(id, next);
    if (next === "narrator" && narrationStatus(book!, chapterIndex!, narrator) !== "ready") setPanel({ kind: "narrator" });
  }

  const share = chapterCharacters(chapter) / AZURE_F0_TTS_MONTHLY_CHARACTERS;
  const tapped = panel?.kind === "word" ? panel : null;
  const paragraph = panel && "paragraph" in panel ? chapter.paragraphs[panel.paragraph]! : "";
  const tappedSentence = tapped && sentenceAt(paragraph, tapped.word.start);
  const lastParagraph = chapter.paragraphs.length - 1;
  const enough = (from: number, to: number) => wordsOf(textForCheck(chapter.paragraphs, from, to)).length >= MIN_CHECK_WORDS;
  const exercise = { paragraph, signIn, scorer, voice, save, list, doneLabel: s.backToBook, onDone: () => setPanel(null) };
  const sheet = tapped && {
    book: id,
    apiUrl,
    signIn,
    voice,
    vocabulary,
    unit: (
      <div class="scale units" role="group" aria-label={s.unit}>
        {(["word", "sentence"] as const).map((u) => (
          <button key={u} type="button" aria-pressed={tapUnit === u} onClick={() => chooseTapUnit(u)}>{s.units[u]}</button>
        ))}
      </div>
    ),
    fromHere: (
      <>
        <h3>{s.fromHere}</h3>
        <div class="actions">
          <button
            type="button"
            onClick={() => {
              setPanel(null);
              void play({ paragraph: tapped.paragraph, offset: tappedSentence?.start ?? 0 });
            }}
          >
            ▶ {s.listenFromHere}
          </button>
          <button type="button" onClick={() => setPanel({ kind: "aloud", paragraph: tapped.paragraph })}>{s.readAloud}</button>
          {shadowSentences(paragraph).length > 0 && <button type="button" onClick={() => setPanel({ kind: "shadow", paragraph: tapped.paragraph })}>{s.shadow}</button>}
        </div>
      </>
    ),
    close: () => setPanel(null),
  };
  return (
    <section class={`card reading reader ${panel ? "with-sheet" : ""}`}>
      <div class="reader-head">
        <button type="button" onClick={close}>{s.back}</button>
        <span class={`badge level ${book.difficulty}`}>{s.difficulty[book.difficulty]}</span>
      </div>
      <h2>{book.title}</h2>
      <p class="muted small">{book.author}</p>
      <label class="field">
        <span>{s.chapter}</span>
        <select value={chapterIndex} onChange={(e) => openChapter(Number(e.currentTarget.value))}>
          {book.chapters.map((c, i) => (
            <option key={i} value={i}>{c.title}</option>
          ))}
        </select>
      </label>
      <div class="scale voices" role="group" aria-label={s.voice}>
        {(["azure", "narrator"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={voiceChoice === v} onClick={() => chooseVoice(v)}>{s.voices[v]}</button>
        ))}
      </div>
      <div class="player">
        {playing ? (
          <button type="button" class="primary" onClick={stop}>{s.pause}</button>
        ) : (
          <button type="button" class="primary" onClick={() => void play(highlight ?? { paragraph: place.current, offset: 0 })}>
            {highlight || place.current > 0 ? s.resume : s.listen}
          </button>
        )}
        <span class="muted small" aria-live="polite">
          {status ?? (narrated ? s.narrator.reading : voiceChoice === "narrator" ? s.narrator.notReady : s.ttsShare(share))}
        </span>
      </div>
      {message && <p class="notice problem" role="alert">{message}</p>}
      {checkDue && !panel && enough(checkFrom.current, place.current) && (
        <div class="notice">
          <p>{s.check.afterTime}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => openCheck(place.current)}>{s.check.start}</button>
            <button type="button" onClick={postponeCheck}>{s.check.notNow}</button>
          </div>
        </div>
      )}
      <p class="muted small">{s.tapHint}</p>
      <audio ref={player} preload="auto" />
      <article lang="en" ref={article} onClick={tap}>
        <h3>{chapter.title}</h3>
        {plain.map((p, i) =>
          highlight?.paragraph === i || tapped?.paragraph === i ? (
            <p key={i} data-paragraph={i}>
              {marked(chapter.paragraphs[i]!, highlight?.paragraph === i ? highlight : null, tapped?.paragraph === i ? ((tapUnit === "sentence" && tappedSentence) || tapped.word) : null)}
            </p>
          ) : (
            p
          ),
        )}
      </article>
      <div class="notice chapter-end">
        <strong>{s.chapterEnd}</strong>
        <div class="actions">
          {enough(0, lastParagraph) && <button type="button" onClick={() => openCheck(lastParagraph)}>{s.check.start}</button>}
          {chapterIndex + 1 < book.chapters.length && <button type="button" class="primary" onClick={() => openChapter(chapterIndex + 1)}>{s.nextChapter}</button>}
        </div>
      </div>

      {panel?.kind === "word" && sheet ? (
        tapUnit === "sentence" && tappedSentence ? (
          <SentenceSheet
            request={{ sentence: tappedSentence.text.replace(/\s+/g, " "), context: textAround(chapter.paragraphs, panel.paragraph, tappedSentence).replace(/\s+/g, " ") }}
            {...sheet}
          />
        ) : (
          <WordSheet request={{ word: panel.word.text, sentence: contextOf(paragraph, panel.word).replace(/\s+/g, " ") }} list={list} {...sheet} />
        )
      ) : panel?.kind === "aloud" ? (
        <Sheet title={s.readAloud} close={() => setPanel(null)} tall>
          <ReadAloud {...exercise} onSpoken={() => log.exercise("aloud")} />
        </Sheet>
      ) : panel?.kind === "shadow" ? (
        <Sheet title={s.shadow} close={() => setPanel(null)} tall>
          <Shadowing {...exercise} apiUrl={apiUrl} narrated={narrated ? { chapter: narrated, paragraph: panel.paragraph } : null} onSpoken={() => log.exercise("shadow")} />
        </Sheet>
      ) : panel?.kind === "check" ? (
        <Sheet title={s.check.title} close={() => setPanel(null)} tall>
          <Check text={panel.text} book={id} chapter={chapterIndex} apiUrl={apiUrl} signIn={signIn} scorer={scorer} voice={voice} save={save} onReading={state.set} onDone={() => setPanel(null)} />
        </Sheet>
      ) : panel?.kind === "narrator" ? (
        <Sheet title={s.narrator.title} close={() => setPanel(null)} tall>
          <Narrator api={api} book={book} chapter={chapterIndex} narrator={narrator} onChange={setNarrator} />
        </Sheet>
      ) : null}
    </section>
  );
}

/** A paragraph with the word being said and what was tapped marked. */
function marked(text: string, said: Highlight | null, tapped: Span | null) {
  const marks = [
    ...(said ? [{ class: "said", from: said.offset, to: said.offset + said.length }] : []),
    // The same text marked twice would show twice.
    ...(tapped && !(said && said.offset < tapped.end && said.offset + said.length > tapped.start) ? [{ class: "tapped", from: tapped.start, to: tapped.end }] : []),
  ].sort((a, b) => a.from - b.from);
  let at = 0;
  const pieces = marks.flatMap((m) => {
    const before = text.slice(at, m.from);
    at = m.to;
    return [before, <mark class={m.class}>{text.slice(m.from, m.to)}</mark>];
  });
  return [...pieces, text.slice(at)];
}

const TAP_UNIT_KEY = "reading-tap";

/** The last choice between word and sentence on this device. */
function storedTapUnit(): TapUnit {
  try {
    return localStorage.getItem(TAP_UNIT_KEY) === "sentence" ? "sentence" : "word";
  } catch {
    return "word";
  }
}

const VOICE_KEY = "reading-voice";

/** The voice chosen for a book on this device. */
function storedVoice(book: string): Voice {
  return storedVoices()[book] === "narrator" ? "narrator" : "azure";
}

function storeVoice(book: string, voice: Voice) {
  try {
    localStorage.setItem(VOICE_KEY, JSON.stringify({ ...storedVoices(), [book]: voice }));
  } catch {
    // No storage: chosen again next time.
  }
}

function storedVoices(): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(VOICE_KEY) ?? "{}");
    return typeof stored === "object" && stored !== null ? (stored as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
