import {
  catalogueItem,
  CONVERSATION_LIMITS,
  caughtWords,
  freeSpeechSubmissions,
  loadCatalogue,
  loadExerciseSets,
  roundWords,
  transcriptPieces,
  type AttemptSubmission,
  type CaughtWord,
  type PracticeCard,
  type RangeItem,
  type TranscriptPiece,
  type Turn,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import setsJson from "../../../content/exercise-sets.v1.json";
import type { ApiProblem } from "../api";
import type { SaveResult } from "../attempts";
import { Card } from "../practice/Card";
import type { ModelVoice } from "../practice/model-voice";
import { Failure } from "../ScoreTest";
import { micPermission, openMicrophone, stopStream } from "../scoring/microphone";
import { CaughtGrammar, useGrammarAnalysis } from "../grammar/CaughtGrammar";
import type { GrammarQueue } from "../grammar/queue";
import { TalkFeedback, useTalkAnalysis, type TalkQueue } from "../range/TalkFeedback";
import { ScoreError, type ScoreFailure, type Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { nextLine, recordTalk, type AnyScenario } from "./api";
import { createOutbox, type Batch, type OutboxStatus } from "./outbox";
import { SavingNote } from "./SavingNote";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

/** One line of the talk: the partner's may be revealed in listening mode; the Learner's own holds its score and its weak words. */
type Line = Turn & { revealed?: boolean; score?: number; pieces?: TranscriptPiece[]; caught?: CaughtWord[] };

type Phase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  | { kind: "speaking"; stop: AbortController; cancel: AbortController; startedAt: number; heard: string | null }
  | { kind: "thinking" }
  | { kind: "not-scored"; failure: ScoreFailure }
  | { kind: "no-line"; problem: ApiProblem };

type Stage = "talk" | "end" | "round" | "round-done";

/**
 * A conversation with Claude as the partner. Each utterance is scored in
 * Azure's unscripted mode and saved as Free Practice in the background, while
 * the partner answers. The partner's lines are spoken; in listening mode their
 * text is hidden until the Learner reveals it. Weak words are underlined; a tap
 * opens a mini-exercise, and all of them make a short round at the end. The
 * Focus Items stay in sight unless the Learner hides them.
 */
export function Conversation(props: {
  scenario: AnyScenario;
  /** What the partner makes room for; empty for a plain conversation. */
  focusItems: RangeItem[];
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  /** Has Claude check the grammar of the whole conversation, and tells what it found. */
  analyse: GrammarQueue["add"];
  /** Takes the finished conversation to the analysis of phrases and structures. */
  talks: TalkQueue;
  /** True as a step of the daily plan: leaving goes on with the plan. */
  inPlan?: boolean;
  /** Called with whether the Learner said anything. */
  onDone: (spoke: boolean) => void;
}) {
  const { scenario, focusItems, apiUrl, signIn, scorer, voice, save, analyse, talks, inPlan = false, onDone } = props;
  const t = strings.talk;
  const leaveLabel = inPlan ? strings.plan.continue : t.leave;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [lines, setLines] = useState<Line[]>([{ speaker: "partner", text: scenario.opening }]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [stage, setStage] = useState<Stage>("talk");
  const [mini, setMini] = useState<CaughtWord | null>(null);
  const [listening, setListening] = useState(prefersListening);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState<OutboxStatus>({ waiting: 0, sending: false, lost: 0 });
  const phrases = useTalkAnalysis(talks);
  const grammar = useGrammarAnalysis(analyse);
  const live = useRef(true);
  const running = useRef<AbortController | null>(null);
  const focusCodes = focusItems.map((i) => i.code);
  const batches = useRef(0);
  const talkNoted = useRef(false);
  /** How many lines the voice has dealt with, so each is spoken by itself once. */
  const heard = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);
  const outbox = useMemo(() => createOutbox(save, (s) => live.current && setSaving(s)), []);

  useEffect(
    () => () => {
      live.current = false;
      running.current?.abort();
      voice.stop();
    },
    [],
  );
  useEffect(() => {
    if (phase.kind !== "speaking") return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [phase.kind]);
  useEffect(() => {
    if (lines.length > 1) bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [lines.length]);
  useEffect(() => {
    // A line that comes during a mini-exercise waits until it is closed.
    if (mini || heard.current === lines.length) return;
    heard.current = lines.length;
    const last = lines.at(-1)!;
    if (last.speaker === "partner") void voice.play(last.text, false);
  }, [lines.length, mini]);

  const utterances = lines.filter((l) => l.speaker === "learner").length;
  const caught = lines.flatMap((l) => l.caught ?? []);
  const round = roundWords(caught);

  function store(attempts: AttemptSubmission[]) {
    outbox.add({ batchId: `${id}-${++batches.current}`, attempts });
  }

  function listenOnly(on: boolean) {
    setListening(on);
    rememberListening(on);
  }

  function reveal(index: number) {
    setLines((all) => all.map((line, i) => (i === index ? { ...line, revealed: true } : line)));
  }

  function practise(word: CaughtWord | null) {
    voice.stop();
    setMini(word);
  }

  async function speak(micAllowed?: boolean) {
    // The microphone must not hear the partner.
    voice.stop();
    if (!(micAllowed ?? (await micPermission()) === "granted")) return setPhase({ kind: "explain-mic" });
    const stop = new AbortController();
    const cancel = new AbortController();
    running.current = cancel;
    setNow(Date.now());
    setPhase({ kind: "speaking", stop, cancel, startedAt: Date.now(), heard: null });
    let attempts: AttemptSubmission[];
    try {
      const scored = await scorer.scoreFreeSpeech({
        stop: stop.signal,
        cancel: cancel.signal,
        maxSeconds: CONVERSATION_LIMITS.utteranceSeconds,
        onPhrase: (heard) => live.current && setPhase((p) => (p.kind === "speaking" ? { ...p, heard } : p)),
      });
      attempts = freeSpeechSubmissions(scored, "free-practice");
    } catch (error) {
      if (!live.current) return;
      if (error instanceof DOMException && error.name === "AbortError") return setPhase({ kind: "idle" });
      return setPhase({ kind: "not-scored", failure: error instanceof ScoreError ? error.failure : { kind: "unreadable", details: String(error) } });
    }
    if (!live.current) return;
    store(attempts);
    // So Claude suggests something new, and other Focus Items have their turn, next time. If it fails, the next utterance tries again.
    if (!talkNoted.current) void recordTalk(apiUrl, id, scenario.id, focusCodes).then((ok) => (talkNoted.current ||= ok));
    const said = learnerLine(attempts);
    setLines((all) => [...all, said]);
    await answer([...lines, said]);
  }

  async function answer(history: Line[]) {
    setPhase({ kind: "thinking" });
    const result = await nextLine(apiUrl, scenario, history.map(({ speaker, text }) => ({ speaker, text })), focusCodes);
    if (!live.current) return;
    if (result.kind !== "ok") return setPhase({ kind: "no-line", problem: result });
    // Not from `history`: a line may have been revealed meanwhile.
    setLines((all) => [...all, { speaker: "partner", text: result.body }]);
    setPhase({ kind: "idle" });
  }

  function end() {
    voice.stop();
    if (utterances === 0) return onDone(false);
    const said = lines.map(({ speaker, text }) => ({ speaker, text }));
    phrases.start({ id, at: new Date().toISOString(), lines: said, focusItems: focusCodes });
    grammar.analyse({ id, source: "conversation", lines: said });
    setStage("end");
  }

  async function allowMic() {
    const result = await openMicrophone();
    if (!result.ok) return setPhase({ kind: "not-scored", failure: { kind: result.reason } });
    stopStream(result.stream);
    await speak(true);
  }

  const exercise = { apiUrl, scorer, voice, signIn, keep: (submission: AttemptSubmission) => store([submission]) };
  const saved = <SavingNote status={saving} retry={() => void outbox.flush()} />;

  if (stage === "round" || stage === "round-done") {
    return (
      <section class="card practice">
        <h2>{scenario.title}</h2>
        {stage === "round" ? (
          <Round words={round} {...exercise} finish={() => setStage("round-done")} />
        ) : (
          <>
            <p class="notice good">{t.roundDone}</p>
            {saved}
            <CaughtGrammar analysis={grammar.analysis} {...exercise} />
            <TalkFeedback analysis={phrases} {...exercise} />
          </>
        )}
        <div class="actions">
          <button type="button" onClick={() => onDone(true)}>{leaveLabel}</button>
        </div>
      </section>
    );
  }

  if (stage === "end") {
    return (
      <section class="card">
        <h2>{t.endTitle}</h2>
        {round.length === 0 ? (
          <p>{t.nothingCaught}</p>
        ) : (
          <>
            <p>{t.caughtIntro}</p>
            <ul class="caught-list" lang="en">{round.map((c) => <li key={c.word}>{c.word}</li>)}</ul>
          </>
        )}
        <CaughtGrammar analysis={grammar.analysis} {...exercise} />
        <TalkFeedback analysis={phrases} {...exercise} />
        {saved}
        <div class="actions">
          {round.length > 0 && <button type="button" class="primary" onClick={() => setStage("round")}>{t.startRound}</button>}
          <button type="button" onClick={() => onDone(true)}>{leaveLabel}</button>
        </div>
      </section>
    );
  }

  const speaking = phase.kind === "speaking";
  return (
    <section class="card talk">
      <h2>{scenario.title}</h2>
      <p class="muted small">{scenario.brief}</p>
      <label class="check">
        <input type="checkbox" checked={listening} onChange={(e) => listenOnly(e.currentTarget.checked)} />
        <span>{t.listeningMode}</span>
      </label>
      <ol class="chat" aria-live="polite">
        {lines.map((line, i) => (
          <li key={i} class={line.speaker}>
            <span class="muted small">{line.speaker === "partner" ? t.partner : t.you(line.score ?? 0)}</span>
            {listening && line.speaker === "partner" && !line.revealed ? (
              <p><button type="button" class="link" onClick={() => reveal(i)}>{t.reveal}</button></p>
            ) : (
              <p lang="en">
                {(line.pieces ?? [{ text: line.text, caught: null }]).map((piece, j) =>
                  piece.caught ? (
                    <button key={j} type="button" class="caught" disabled={speaking} aria-label={t.practiseWord(piece.text)} onClick={() => practise(piece.caught)}>
                      {piece.text}
                    </button>
                  ) : (
                    piece.text
                  ),
                )}
              </p>
            )}
            {line.speaker === "partner" && (
              <div class="replay small">
                <button type="button" class="link" disabled={speaking || mini !== null} onClick={() => void voice.play(line.text, false)}>▶ {t.replay}</button>
                <button type="button" class="link" disabled={speaking || mini !== null} onClick={() => void voice.play(line.text, true)}>🐢 {t.replaySlow}</button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {focusItems.length > 0 && <FocusReminder items={focusItems} />}

      {mini ? (
        <MiniExercise key={`${mini.word}-${mini.index}`} word={mini} {...exercise} close={() => practise(null)} />
      ) : phase.kind === "explain-mic" ? (
        <div class="notice">
          <h3>{strings.micTitle}</h3>
          <p>{strings.micBody}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => void allowMic()}>{strings.micAllow}</button>
            <button type="button" onClick={() => setPhase({ kind: "idle" })}>{strings.cancel}</button>
          </div>
        </div>
      ) : phase.kind === "speaking" ? (
        <div class="notice">
          <p class="listening">{strings.diagnosis.freeElapsed((now - phase.startedAt) / 1000)}</p>
          {phase.heard && <p class="muted small" lang="en">… {phase.heard}</p>}
          <div class="actions">
            <button type="button" class="primary" onClick={() => phase.stop.abort()}>{t.done}</button>
            <button type="button" onClick={() => phase.cancel.abort()}>{strings.cancel}</button>
          </div>
        </div>
      ) : phase.kind === "thinking" ? (
        <p class="muted" aria-busy="true">{t.thinking}</p>
      ) : (
        <>
          {phase.kind === "not-scored" && <Failure failure={phase.failure} signIn={signIn} />}
          {phase.kind === "no-line" && <NoLine problem={phase.problem} signIn={signIn} retry={() => void answer(lines)} />}
          <p class="muted small">
            {utterances >= CONVERSATION_LIMITS.utterances ? t.limit : phase.kind === "idle" ? t.speakHint : ""}
            {caught.length > 0 && ` ${t.caught(caught.length)}.`}
          </p>
          <div class="actions">
            {phase.kind !== "no-line" && utterances < CONVERSATION_LIMITS.utterances && (
              <button type="button" class="primary" onClick={() => void speak()}>{t.speak}</button>
            )}
            <button type="button" onClick={end}>{utterances > 0 ? t.finish : inPlan ? strings.plan.skip : t.leave}</button>
          </div>
        </>
      )}
      <div ref={bottom} />
    </section>
  );
}

const LISTENING_KEY = "listening-mode";

/** Listening mode stays as the Learner left it on this device. */
function prefersListening(): boolean {
  try {
    return localStorage.getItem(LISTENING_KEY) === "on";
  } catch {
    return false;
  }
}

function rememberListening(on: boolean): void {
  try {
    if (on) localStorage.setItem(LISTENING_KEY, "on");
    else localStorage.removeItem(LISTENING_KEY);
  } catch {
    // No storage: the choice holds for this conversation.
  }
}

/** What the Learner said, from the Attempts of one utterance. */
function learnerLine(attempts: AttemptSubmission[]): Line {
  const parts = attempts.map(({ attempt }) => ({ attempt, caught: caughtWords(catalogue, sets, attempt) }));
  const words = parts.reduce((n, { attempt }) => n + attempt.words.length, 0);
  return {
    speaker: "learner",
    // Azure can leave the display text empty; the partner still needs the words.
    text: parts.map(({ attempt }) => attempt.recognizedText || attempt.words.map((w) => w.word).join(" ")).join(" ").slice(0, CONVERSATION_LIMITS.learnerText),
    score: parts.reduce((sum, { attempt }) => sum + attempt.scores.pronunciation * attempt.words.length, 0) / Math.max(1, words),
    pieces: parts.flatMap(({ attempt, caught }, i) => [...(i > 0 ? [{ text: " ", caught: null }] : []), ...transcriptPieces(attempt, caught)]),
    caught: parts.flatMap(({ caught }) => caught),
  };
}

type Exercise = Pick<Parameters<typeof Card>[0], "apiUrl" | "scorer" | "voice" | "signIn" | "keep">;

const itemOf = (word: CaughtWord) => (word.code === null ? null : catalogueItem(catalogue, word.code));
const wordCard = (word: CaughtWord): PracticeCard => ({ kind: "phrase", text: word.word, ...(word.ipa ? { ipa: word.ipa } : {}) });

/** Practice on the spot: the minimal pair with the weak sound, then the word itself. */
function MiniExercise({ word, close, ...exercise }: Exercise & { word: CaughtWord; close: () => void }) {
  const t = strings.talk;
  const [pairDone, setPairDone] = useState(word.pair === null);
  return (
    <div class="notice practice">
      <h3>{t.miniTitle(word.word)}</h3>
      {word.pair && !pairDone ? (
        <Card key="pair" {...exercise} card={{ kind: "pair", ...word.pair }} title={t.miniPair} nextLabel={strings.practice.next} item={itemOf(word)} next={() => setPairDone(true)} />
      ) : (
        <Card key="word" {...exercise} card={wordCard(word)} title={t.miniWord} nextLabel={t.close} item={itemOf(word)} next={close} />
      )}
      <div class="actions">
        <button type="button" onClick={close}>{t.close}</button>
      </div>
    </div>
  );
}

/** The Focus Items to try in this conversation; hidden, they can be tried from memory. */
function FocusReminder({ items }: { items: RangeItem[] }) {
  const t = strings.focus;
  const [shown, setShown] = useState(true);
  return (
    <div class="focus-reminder small">
      <button type="button" class="link" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? t.hide : t.show(items.length)}</button>
      {shown && <ul lang="en">{items.map((i) => <li key={i.code}>{i.title}</li>)}</ul>}
    </div>
  );
}

/** The caught words, one card each. */
function Round({ words, finish, ...exercise }: Exercise & { words: CaughtWord[]; finish: () => void }) {
  const t = strings.talk;
  // Fixed when the round starts.
  const [cards] = useState(words);
  const [index, setIndex] = useState(0);
  const last = index + 1 === cards.length;
  return (
    <Card
      key={index}
      {...exercise}
      card={wordCard(cards[index]!)}
      title={t.roundCard(index + 1, cards.length)}
      nextLabel={last ? strings.practice.finish : strings.practice.next}
      item={itemOf(cards[index]!)}
      next={() => (last ? finish() : setIndex(index + 1))}
    />
  );
}

function NoLine({ problem, signIn, retry }: { problem: ApiProblem; signIn: string; retry: () => void }) {
  const f = strings.talk.failure;
  const final = problem.kind === "error" && (problem.error === "daily_limit" || problem.error === "llm_not_configured");
  const message =
    problem.kind !== "error" ? f[problem.kind] : problem.error === "daily_limit" || problem.error === "llm_not_configured" ? f[problem.error] : f.other;
  return (
    <div class="problem notice" role="alert">
      <p>{message}</p>
      <div class="actions">
        {problem.kind === "signed-out" && <a class="button" href={signIn} target="_blank" rel="noopener">{strings.signIn}</a>}
        {!final && <button type="button" onClick={retry}>{strings.retry}</button>}
      </div>
    </div>
  );
}
