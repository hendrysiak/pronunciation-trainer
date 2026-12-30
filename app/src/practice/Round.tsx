import {
  buildRound,
  cardScore,
  cardText,
  catalogueItem,
  loadCatalogue,
  loadExerciseSets,
  MAX_FAILED_TRIES,
  MAX_RETURNS,
  nextCards,
  ROUND_PASS_SCORE,
  SELF_ASSESSMENTS,
  SESSION_CARDS,
  SUBMISSION_LIMITS,
  wordQueue,
  wordStats,
  type AttemptSubmission,
  type AzureUsage,
  type CatalogueItem,
  type LearnerWords,
  type ListedWord,
  type RoundCard,
  type RoundResponse,
  type SelfAssessment,
  type TargetView,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import setsJson from "../../../content/exercise-sets.v1.json";
import { SavingNote } from "../conversation/SavingNote";
import { submitWordReview } from "../words/api";
import { createOutbox, type OutboxStatus } from "../conversation/outbox";
import { requestFeedback } from "../feedback/api";
import { Tip } from "../feedback/Tip";
import type { ScoreFailure, Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { submitAssessment, submitCard } from "./api";
import { missedText, Model, recordCard, stagePrompt, WordScores, type Stage } from "./Card";
import type { ModelVoice } from "./model-voice";
import { RecorderControls, useRecorder } from "./recorder";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

/** How long a score stays before the next card; longer for a weak one, to leave time for "Why?". */
const ADVANCE_MS = { good: 1600, weak: 3000, failed: 4000 };

/** Failures about the recording itself. Without a server or a microphone the next card would fail too. */
const CARD_FAILURES: readonly ScoreFailure["kind"][] = ["no-speech", "other-words", "azure", "unreadable"];

/** One scored card: `code` null for a Word List word. */
interface Done {
  code: string | null;
  score: number | null;
  submission: AttemptSubmission;
}

interface Exercise {
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
}

/**
 * Quick rounds, one after another; each starts from where the last one left the
 * Targets. As a step of the daily plan it is a single round.
 */
export function Round(
  props: Exercise & {
    targets: TargetView[];
    /** The Word List as it stands now. */
    words: ListedWord[];
    /** Takes in the Word List and the Azure usage after each review. */
    onReview: (words: LearnerWords, usage: AzureUsage | null) => void;
    /** Called when a round is finished: no cards left and at least one of them scored. */
    onRound: () => void;
    /** A round of due words alone. */
    onlyWords?: boolean;
    /** The daily plan's warm-up: how many cards, how many of them due words, and which Targets the others may train. */
    warmUp?: { cards: number; words: number; targets: string[] };
    /** Called with where the round left the Targets and how many cards were scored. */
    onDone: (targets: TargetView[], cards: number) => void;
  },
) {
  const [targets, setTargets] = useState(props.targets);
  const [number, setNumber] = useState(1);
  return <OneRound key={number} {...props} targets={targets} setTargets={setTargets} again={() => setNumber(number + 1)} />;
}

/**
 * One quick round: a tap records a card, it is scored and the next one comes by
 * itself; a weak card comes back three cards later. Every card is sent as soon
 * as it is scored, so the round can stop at any time.
 */
function OneRound(
  props: Exercise & {
    targets: TargetView[];
    setTargets: (targets: TargetView[]) => void;
    words: ListedWord[];
    onReview: (words: LearnerWords, usage: AzureUsage | null) => void;
    onRound: () => void;
    onlyWords?: boolean;
    warmUp?: { cards: number; words: number; targets: string[] };
    again: () => void;
    onDone: (targets: TargetView[], cards: number) => void;
  },
) {
  const { targets, setTargets, words, onReview, onRound, onlyWords = false, warmUp, again, onDone, ...exercise } = props;
  const r = strings.round;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [queue, setQueue] = useState(() => {
    const now = new Date();
    // The due words are the first ones of the queue.
    const ordered = wordQueue(words, now, Math.random).slice(0, onlyWords ? wordStats(words, now).due : undefined);
    return buildRound({
      catalogue,
      sets,
      words: ordered,
      targets: onlyWords ? [] : warmUp ? targets.filter((t) => warmUp.targets.includes(t.code)) : targets,
      random: Math.random,
      ...(warmUp ? { count: warmUp.cards, wordsFirst: warmUp.words } : {}),
    });
  });
  const [done, setDone] = useState<Done[]>([]);
  const [turn, setTurn] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [news, setNews] = useState<string[]>([]);
  const [saving, setSaving] = useState<OutboxStatus>({ waiting: 0, sending: false, lost: 0 });
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);
  /** The card each batch on its way was recorded for. */
  const cards = useRef(new Map<string, RoundCard>());
  const sent = useRef(0);
  const titles = useRef(new Map(targets.map((t) => [t.code, t.title])));

  function moved({ session, promotion, targets: now }: RoundResponse, code: string) {
    if (!live.current) return;
    for (const t of now) titles.current.set(t.code, t.title);
    setTargets(now);
    if (!session) return;
    const title = titles.current.get(code) ?? code;
    const lines = [`${title}. ${r.session(session.score, session.passed)}`];
    if (promotion) lines.push(promotion.to === "consolidating" ? r.finished(title) : r.promoted(title, strings.targets.rungs[promotion.to] ?? promotion.to));
    setNews((n) => [...n, ...lines]);
  }

  const outbox = useMemo(
    () =>
      createOutbox(
        async (batch) => {
          const { card, target } = cards.current.get(batch.batchId)!;
          if (!target) {
            const result = await submitWordReview(exercise.apiUrl, { reviewId: batch.batchId, word: cardText(card), attempts: batch.attempts });
            if (result.kind !== "ok") return result;
            onReview(result.body.words, result.body.azureUsage);
            return { kind: "saved", azureUsage: result.body.azureUsage };
          }
          const result = await submitCard(exercise.apiUrl, { cardId: batch.batchId, ...target, attempts: batch.attempts });
          if (result.kind !== "ok") return result;
          moved(result.body, target.code);
          return { kind: "saved", azureUsage: null };
        },
        (status) => live.current && setSaving(status),
      ),
    [],
  );

  function keep(card: RoundCard, submission: AttemptSubmission, score: number | null) {
    const batchId = `${id}-${++sent.current}`;
    cards.current.set(batchId, card);
    outbox.add({ batchId, attempts: [submission] });
    setDone((d) => [...d, { code: card.target?.code ?? null, score, submission }]);
  }

  function next(rest: RoundCard[]) {
    setQueue(rest);
    setTurn((n) => n + 1);
  }

  const current = queue[0];
  const finished = !current && done.length > 0;
  useEffect(() => {
    if (finished) onRound();
  }, [finished]);
  if (current && !stopped) {
    return (
      <section class="card practice">
        <h2>{onlyWords ? r.wordsTitle : r.title}</h2>
        <p class="muted small">{r.left(done.length, queue.length)}</p>
        <QuickCard
          key={turn}
          {...exercise}
          current={current}
          keep={(submission, score) => keep(current, submission, score)}
          next={(score) => next(nextCards(queue, score))}
          skip={() => next(queue.slice(1))}
        />
        <div class="actions">
          <button type="button" onClick={() => setStopped(true)}>{r.stop}</button>
        </div>
      </section>
    );
  }

  const groups = [...new Set(done.map((d) => d.code))].map((code) => {
    const cards = done.filter((d) => d.code === code);
    const scores = cards.flatMap((d) => (d.score === null ? [] : [d.score]));
    return {
      code,
      title: code === null ? r.words : (titles.current.get(code) ?? code),
      average: scores.length === 0 ? null : Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      cards,
      view: targets.find((t) => t.code === code),
    };
  });
  const toAssess = groups.find((g) => g.view?.measure === "indicative" && g.view.roundCards >= SESSION_CARDS[g.view.rung]);

  return (
    <section class="card practice">
      <h2>{done.length === 0 ? (onlyWords ? r.noneDue : r.nothing) : r.doneTitle(done.length)}</h2>
      <ul class="entries">
        {groups.map((g) => (
          <li key={g.code ?? "words"} class={`entry ${g.average === null ? "" : g.average >= ROUND_PASS_SCORE ? "good" : "fair"}`}>
            <strong>{g.title}</strong>
            <p class="small">{r.average(g.average, g.cards.length)}</p>
            {g.view && g.view.roundCards > 0 && <p class="muted small">{r.towards(Math.min(g.view.roundCards, SESSION_CARDS[g.view.rung]), SESSION_CARDS[g.view.rung])}</p>}
          </li>
        ))}
      </ul>
      {news.map((line, i) => <p key={i} class="notice good">{line}</p>)}
      <SavingNote status={saving} retry={() => void outbox.flush()} />
      {toAssess && saving.waiting === 0 && (
        <Assessment
          apiUrl={exercise.apiUrl}
          sessionId={id}
          code={toAssess.code!}
          title={toAssess.title}
          attempts={toAssess.cards.map((d) => d.submission)}
          done={(response) => moved(response, toAssess.code!)}
        />
      )}
      <div class="actions">
        {!warmUp && <button type="button" class="primary" disabled={saving.waiting > 0} onClick={again}>{r.again}</button>}
        <button type="button" class={warmUp ? "primary" : ""} disabled={saving.sending} onClick={() => onDone(targets, done.length)}>
          {saving.waiting > 0 && !saving.sending ? r.leaveUnsaved : warmUp ? strings.plan.continue : r.leave}
        </button>
      </div>
    </section>
  );
}

/** One card of the round: tap, say it, see the score; the next card comes by itself unless "Why?" is open. */
function QuickCard(
  props: Exercise & {
    current: RoundCard;
    keep: (submission: AttemptSubmission, score: number | null) => void;
    next: (score: number | null) => void;
    skip: () => void;
  },
) {
  const { current, apiUrl, signIn, scorer, voice, keep, next, skip } = props;
  const r = strings.round;
  const item: CatalogueItem | null = current.target && catalogueItem(catalogue, current.target.code);
  const [scored, setScored] = useState<{ submission: AttemptSubmission; score: number | null } | null>(null);
  const [stage, setStage] = useState<Stage>("say");
  const [why, setWhy] = useState(false);
  const [failures, setFailures] = useState(0);
  const gaveUp = failures >= MAX_FAILED_TRIES;
  const recorder = useRecorder(
    async (signal, turn) => {
      const submission = await recordCard({ scorer, voice, card: current.card, item, signal, turn, onStage: setStage });
      // A Word List word is a review of that word, not practice of a Target.
      return item ? submission : { ...submission, activity: "word-review" as const };
    },
    (submission) => {
      const score = cardScore(item, [submission.attempt], undefined, current.card.kind === "pair" ? [current.card] : []);
      keep(submission, score);
      setScored({ submission, score });
    },
    (failure) => {
      if (CARD_FAILURES.includes(failure.kind)) setFailures((n) => n + 1);
    },
  );
  const missed = scored && missedText(current.card, item, scored.submission.attempt);
  const good = scored !== null && scored.score !== null && scored.score >= ROUND_PASS_SCORE;

  useEffect(() => {
    if (!scored || why) return;
    const timer = setTimeout(() => next(scored.score), good ? ADVANCE_MS.good : ADVANCE_MS.weak);
    return () => clearTimeout(timer);
  }, [scored, why]);

  // A card that cannot be scored must not hold up the round.
  useEffect(() => {
    if (!gaveUp) return;
    const timer = setTimeout(skip, ADVANCE_MS.failed);
    return () => clearTimeout(timer);
  }, [gaveUp]);

  return (
    <div class="part">
      <p class="muted small">{item ? item.title : r.words}</p>
      <Model card={current.card} voice={voice} disabled={recorder.phase.kind === "recording"} />
      {!scored ? (
        <RecorderControls recorder={recorder} signIn={signIn} prompt={stagePrompt(current.card, stage)}>
          {gaveUp ? (
            <>
              <p aria-live="polite">{r.gaveUp(failures)}</p>
              <button type="button" class="primary" onClick={skip}>{r.next}</button>
            </>
          ) : (
            <>
              <button type="button" class="primary speak" onClick={() => void recorder.start()}>{r.speak}</button>
              <button type="button" onClick={skip}>{r.skip}</button>
            </>
          )}
        </RecorderControls>
      ) : (
        <div class="result" aria-live="polite">
          <p class={`round-score ${good ? "good" : "fair"}`}>{scored.score ?? "–"}</p>
          <p>{good ? r.good : current.returns >= MAX_RETURNS ? r.lastTry : scored.score === null && !missed ? r.unclear : r.returns}</p>
          {missed && <p>{missed}</p>}
          {why && (
            <>
              <p class="muted" lang="en">{strings.heard(scored.submission.attempt.recognizedText)}</p>
              <WordScores attempt={scored.submission.attempt} />
              <Tip apiUrl={apiUrl} item={item} submission={scored.submission} />
            </>
          )}
          <div class="actions">
            <button type="button" class="primary" onClick={() => next(scored.score)}>{r.next}</button>
            {!why && <button type="button" onClick={() => setWhy(true)}>{r.why}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** The self-assessment of an indicative Target whose cards now make a full session; Claude's verdict is asked for without it. */
function Assessment(props: {
  apiUrl: string;
  sessionId: string;
  code: string;
  title: string;
  attempts: AttemptSubmission[];
  done: (response: RoundResponse) => void;
}) {
  const { apiUrl, sessionId, code, title, attempts, done } = props;
  const r = strings.round;
  const [state, setState] = useState<"asking" | "sending" | "failed">("asking");
  /** Claude's verdict, kept so that a retry does not ask twice. */
  const verdict = useRef<boolean | null>(null);

  async function send(selfAssessment: SelfAssessment) {
    setState("sending");
    if (verdict.current === null) {
      const comment = await requestFeedback(apiUrl, { scope: "session", code, attempts: attempts.slice(-SUBMISSION_LIMITS.attemptsPerRequest) });
      // Without a verdict the session could not pass: keep the cards and ask again.
      if (comment.kind !== "ok") return setState("failed");
      verdict.current = comment.body.wentWell;
    }
    const result = await submitAssessment(apiUrl, { sessionId, code, selfAssessment, claudeAgrees: verdict.current });
    if (result.kind !== "ok") return setState("failed");
    done(result.body);
  }

  return (
    <div class="notice">
      <h3>{r.selfTitle(title)}</h3>
      <p class="muted small">{r.selfHint}</p>
      {state === "sending" ? (
        <p aria-busy="true">{strings.practice.submitting}</p>
      ) : (
        <div class="scale">
          {SELF_ASSESSMENTS.map((s) => (
            <button key={s} type="button" onClick={() => void send(s)}>{strings.practice.selfOptions[s]}</button>
          ))}
        </div>
      )}
      {state === "failed" && <p role="alert">{r.selfFailed}</p>}
    </div>
  );
}
