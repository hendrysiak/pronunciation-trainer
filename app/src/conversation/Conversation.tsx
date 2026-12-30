import {
  catalogueItem,
  CONVERSATION_LIMITS,
  caughtWords,
  freeSpeechSubmissions,
  loadCatalogue,
  loadExerciseSets,
  openingCodes,
  roundWords,
  speechPace,
  takeWeakWords,
  transcriptPieces,
  type AttemptSubmission,
  type Behaviour,
  type CaughtWord,
  type Opening,
  type PracticeCard,
  type SpokenWord,
  type Take,
  type TranscriptPiece,
  type Turn,
  type WordScore,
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
import { TakeChanges } from "./TakeChanges";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

/** One line of the talk: the partner's may be revealed in listening mode; the Learner's own holds its score and its weak words. */
type Line = Turn & { revealed?: boolean; score?: number; pieces?: TranscriptPiece[]; caught?: CaughtWord[]; /** All its words, to mark the weak ones in the text. */ words?: WordScore[]; /** The partner cut the Learner off. */ cut?: boolean; /** The partner closed the conversation with it. */ ended?: boolean };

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
 * openings stay in sight unless the Learner hides them. A partner who cuts in
 * gives each turn a short time limit. After the feedback the same conversation
 * can be had again, and is then compared with the one before. When everything is
 * settled the partner says goodbye; the Learner ends the conversation or talks on.
 */
export function Conversation(props: {
  scenario: AnyScenario;
  /** What the partner makes room for; empty for a plain conversation. */
  openings: Opening[];
  /** How the partner makes it harder; null: they don't. */
  behaviour: Behaviour | null;
  /** The earlier take of this conversation, to compare with. */
  first: Take | null;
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
  /** Has the same conversation again, compared with this one. */
  onAgain: (take: Take) => void;
  /** Called with whether the Learner said anything. */
  onDone: (spoke: boolean) => void;
}) {
  const { scenario, openings, behaviour, first, apiUrl, signIn, scorer, voice, save, analyse, talks, inPlan = false, onAgain, onDone } = props;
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
  /** The words' times, one list for each utterance. */
  const recordings = useRef<SpokenWord[][]>([]);
  /** This conversation once it has ended; its suggestions come later. */
  const [take, setTake] = useState<Take | null>(null);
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
    let cut: boolean;
    try {
      const scored = await scorer.scoreFreeSpeech({
        stop: stop.signal,
        cancel: cancel.signal,
        maxSeconds: behaviour?.turnSeconds ?? CONVERSATION_LIMITS.utteranceSeconds,
        onListening: () => live.current && setPhase((p) => (p.kind === "speaking" ? { ...p, startedAt: Date.now() } : p)),
        onPhrase: (heard) => live.current && setPhase((p) => (p.kind === "speaking" ? { ...p, heard } : p)),
      });
      attempts = freeSpeechSubmissions(scored, "free-practice");
      // It ended by itself: the time was up. What was said until then counts like any other utterance.
      cut = behaviour?.turnSeconds !== undefined && !stop.signal.aborted;
      recordings.current.push(scored.flatMap((s) => s.timings));
    } catch (error) {
      if (!live.current) return;
      if (error instanceof DOMException && error.name === "AbortError") return setPhase({ kind: "idle" });
      return setPhase({ kind: "not-scored", failure: error instanceof ScoreError ? error.failure : { kind: "unreadable", details: String(error) } });
    }
    if (!live.current) return;
    store(attempts);
    // So Claude suggests something new, and other Focus Items have their turn, next time. If it fails, the next utterance tries again.
    if (!talkNoted.current) void recordTalk(apiUrl, id, scenario.id, openingCodes(openings).focusItems ?? []).then((ok) => (talkNoted.current ||= ok));
    const said = { ...learnerLine(attempts), cut };
    setLines((all) => [...all, said]);
    await answer([...lines, said]);
  }

  async function answer(history: Line[]) {
    setPhase({ kind: "thinking" });
    const result = await nextLine(apiUrl, scenario, history.map(({ speaker, text }) => ({ speaker, text })), {
      openings,
      behaviour: behaviour?.id ?? null,
      interrupted: history.at(-1)?.cut ?? false,
    });
    if (!live.current) return;
    if (result.kind !== "ok") return setPhase({ kind: "no-line", problem: result });
    // Not from `history`: a line may have been revealed meanwhile.
    const { line, said, ended } = result.body;
    setLines((all) => [...all.map((l, i) => (said !== null && i === history.length - 1 ? withText(l, said) : l)), { speaker: "partner", text: line, ended }]);
    setPhase({ kind: "idle" });
  }

  function end() {
    voice.stop();
    if (utterances === 0) return onDone(false);
    const said = lines.map(({ speaker, text }) => ({ speaker, text }));
    const at = new Date().toISOString();
    const measures = { behaviour: behaviour?.id ?? null, pace: speechPace(recordings.current), weakWords: takeWeakWords(caught.map((c) => c.word)) };
    phrases.start({ id, at, lines: said, ...openingCodes(openings), take: { scenarioId: scenario.id, isSecond: first !== null, ...measures } });
    setTake({ id, at, scenarioId: scenario.id, openings, suggestions: [], ...measures });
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

  const { outcome } = phrases;
  const feedback = outcome !== null && outcome !== "working" && outcome.kind === "ok" ? outcome.body : null;
  const changes = first && take && (
    <TakeChanges
      first={first}
      second={{ ...take, said: lines.filter((l) => l.speaker === "learner").map((l) => l.text).join(" "), used: feedback && feedback.uses.map((u) => u.title) }}
      working={outcome === "working"}
    />
  );
  // After the feedback, so that it can be used.
  const again = take && outcome !== "working" && (
    <button type="button" onClick={() => onAgain({ ...take, suggestions: (feedback?.suggestions ?? []).map(({ title, sentence, richer }) => ({ title, sentence, richer })) })}>
      {t.again.now}
    </button>
  );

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
            {changes}
            <CaughtGrammar analysis={grammar.analysis} {...exercise} />
            <TalkFeedback analysis={phrases} {...exercise} />
          </>
        )}
        <div class="actions end-actions">
          {stage === "round-done" && again}
          <button type="button" onClick={() => onDone(true)}>{leaveLabel}</button>
        </div>
      </section>
    );
  }

  if (stage === "end") {
    return (
      <section class="card">
        <h2>{t.endTitle}</h2>
        {changes}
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
        {again && first === null && <p class="muted small">{t.again.hint}</p>}
        <div class="actions end-actions">
          {round.length > 0 && <button type="button" class="primary" onClick={() => setStage("round")}>{t.startRound}</button>}
          {again}
          <button type="button" onClick={() => onDone(true)}>{leaveLabel}</button>
        </div>
      </section>
    );
  }

  const speaking = phase.kind === "speaking";
  const goodbye = phase.kind === "idle" && lines.at(-1)!.ended === true;
  return (
    <section class="card talk">
      <h2>{scenario.title}</h2>
      <p class="muted small">{scenario.brief}</p>
      {behaviour && <p class="small"><strong>{behaviour.title}:</strong> {behaviour.brief}</p>}
      <label class="check">
        <input type="checkbox" checked={listening} onChange={(e) => listenOnly(e.currentTarget.checked)} />
        <span>{t.listeningMode}</span>
      </label>
      <ol class="chat" aria-live="polite">
        {lines.map((line, i) => (
          <li key={i} class={line.speaker}>
            <span class="muted small">{line.speaker === "partner" ? t.partner : t.you(line.score ?? 0)}{line.cut && ` · ${t.cutOff}`}</span>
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
      {openings.length > 0 && <Reminder items={openings} />}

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
          <p class="listening">{behaviour?.turnSeconds === undefined ? strings.diagnosis.freeElapsed((now - phase.startedAt) / 1000) : t.timeLeft(Math.max(0, Math.min(behaviour.turnSeconds, behaviour.turnSeconds - (now - phase.startedAt) / 1000)))}</p>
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
            {utterances >= CONVERSATION_LIMITS.utterances ? t.limit : goodbye ? t.goodbye : phase.kind === "idle" ? t.speakHint : ""}
            {caught.length > 0 && ` ${t.caught(caught.length)}.`}
          </p>
          <div class="actions">
            {goodbye && <button type="button" class="primary" onClick={end}>{t.finish}</button>}
            {phase.kind !== "no-line" && utterances < CONVERSATION_LIMITS.utterances && (
              <button type="button" class={goodbye ? "" : "primary"} onClick={() => void speak()}>{goodbye ? t.keepTalking : t.speak}</button>
            )}
            {!goodbye && <button type="button" onClick={end}>{utterances > 0 ? t.finish : inPlan ? strings.plan.skip : t.leave}</button>}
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
  const words = attempts.flatMap(({ attempt }) => attempt.words);
  let before = 0;
  const caught = attempts.flatMap(({ attempt }) => {
    const from = before;
    before += attempt.words.length;
    return caughtWords(catalogue, sets, attempt).map((c) => ({ ...c, index: from + c.index }));
  });
  // Azure can leave the display text empty; the partner still needs the words.
  const text = attempts.map(({ attempt }) => attempt.recognizedText || attempt.words.map((w) => w.word).join(" ")).join(" ").slice(0, CONVERSATION_LIMITS.learnerText);
  const score = attempts.reduce((sum, { attempt }) => sum + attempt.scores.pronunciation * attempt.words.length, 0) / Math.max(1, words.length);
  return withText({ speaker: "learner", text, score, words, caught }, text);
}

/** The Learner's line with this text, its weak words marked in it. */
function withText(line: Line, text: string): Line {
  return { ...line, text, pieces: transcriptPieces({ recognizedText: text, words: line.words ?? [] }, line.caught ?? []) };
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

/** What to try to use in this conversation; hidden, they can be tried from memory. */
function Reminder({ items }: { items: Opening[] }) {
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
