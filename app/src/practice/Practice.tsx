import {
  cardText,
  catalogueItem,
  loadCatalogue,
  loadExerciseSets,
  practiceCards,
  SELF_ASSESSMENTS,
  sessionCards,
  SUBMISSION_LIMITS,
  targetScore,
  weakPhonemes,
  type AttemptSubmission,
  type PracticeCard,
  type PracticeResponse,
  type SelfAssessment,
  type TargetView,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import setsJson from "../../../content/exercise-sets.v1.json";
import { Failure } from "../ScoreTest";
import { micPermission, openMicrophone, stopStream } from "../scoring/microphone";
import { ScoreError, type ScoreFailure, type Scored, type Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { submitPractice, type PracticeResult } from "./api";
import type { ModelVoice } from "./model-voice";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

type CardPhase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  | { kind: "recording"; controller: AbortController }
  | { kind: "scored"; scored: Scored }
  | { kind: "failed"; failure: ScoreFailure };

type Stage =
  | { kind: "cards" }
  | { kind: "self" }
  | { kind: "sending" }
  | { kind: "problem"; problem: Exclude<PracticeResult, { kind: "ok" }> }
  | { kind: "done"; body: PracticeResponse };

/**
 * One Targeted Practice session on the minimal-pairs rung: a few cards, each
 * heard from the model voice (normal or slow), recorded and scored on the
 * Target's sounds, with Repeat and Next. At the end the session is sent once;
 * the server scores it again and may move the Target up.
 */
export function Practice(props: {
  target: TargetView;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  onDone: () => void;
}) {
  const { target, apiUrl, signIn, scorer, voice, onDone } = props;
  const p = strings.practice;
  const item = catalogueItem(catalogue, target.code);
  const cards = useMemo(() => sessionCards(practiceCards(catalogue, sets, target.code), target.sessionCount), [target.code, target.sessionCount]);
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>({ kind: "cards" });
  const [selfAssessment, setSelfAssessment] = useState<SelfAssessment | null>(null);
  const attempts = useRef<AttemptSubmission[]>([]);

  async function send(self: SelfAssessment | null) {
    setStage({ kind: "sending" });
    const result = await submitPractice(apiUrl, {
      sessionId,
      code: target.code,
      // Repeats can add up: the latest recordings, within one request's limit.
      attempts: attempts.current.slice(-SUBMISSION_LIMITS.attemptsPerRequest),
      selfAssessment: self,
      // Claude's comment on a session comes with the Polish tips; until then there is none.
      claudeAgrees: null,
    });
    setStage(result.kind === "ok" ? { kind: "done", body: result.body } : { kind: "problem", problem: result });
  }

  function next() {
    if (index + 1 < cards.length) return setIndex(index + 1);
    if (attempts.current.length === 0) return onDone();
    if (item.measure === "indicative") return setStage({ kind: "self" });
    void send(null);
  }

  return (
    <section class="card practice">
      <h2>{p.title(target.title)}</h2>
      {stage.kind === "cards" && cards[index] && (
        <CardView
          key={index}
          card={cards[index]!}
          number={index + 1}
          count={cards.length}
          last={index + 1 === cards.length}
          scorer={scorer}
          voice={voice}
          signIn={signIn}
          score={(scored) => targetScore(item, [scored.attempt])}
          keep={(scored) => attempts.current.push({ activity: "targeted-practice", audioSeconds: scored.audioSeconds, attempt: scored.attempt })}
          next={next}
        />
      )}
      {stage.kind === "cards" && (
        <div class="actions">
          <button type="button" onClick={onDone}>{p.leave}</button>
        </div>
      )}
      {stage.kind === "self" && (
        <div class="part">
          <h3>{p.selfTitle}</h3>
          <p class="muted small">{p.selfHint}</p>
          <div class="scale">
            {SELF_ASSESSMENTS.map((s) => (
              <button key={s} type="button" aria-pressed={selfAssessment === s} onClick={() => setSelfAssessment(s)}>
                {p.selfOptions[s]}
              </button>
            ))}
          </div>
          <div class="actions">
            <button type="button" class="primary" disabled={selfAssessment === null} onClick={() => void send(selfAssessment)}>
              {p.finish}
            </button>
          </div>
        </div>
      )}
      {stage.kind === "sending" && <p aria-busy="true">{p.submitting}</p>}
      {stage.kind === "problem" && (
        <ProblemCard
          problem={stage.problem}
          signIn={signIn}
          retry={() => void send(selfAssessment)}
          back={onDone}
        />
      )}
      {stage.kind === "done" && <Result body={stage.body} code={target.code} back={onDone} />}
    </section>
  );
}

function CardView(props: {
  card: PracticeCard;
  number: number;
  count: number;
  last: boolean;
  scorer: Scorer;
  voice: ModelVoice;
  signIn: string;
  score: (scored: Scored) => number | null;
  keep: (scored: Scored) => void;
  next: () => void;
}) {
  const { card, number, count, last, scorer, voice, signIn, score, keep, next } = props;
  const p = strings.practice;
  const [phase, setPhase] = useState<CardPhase>({ kind: "idle" });
  const live = useRef(true);
  const running = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      live.current = false;
      running.current?.abort();
    },
    [],
  );

  async function record(micAllowed?: boolean) {
    if (!(micAllowed ?? (await micPermission()) === "granted")) return setPhase({ kind: "explain-mic" });
    const controller = new AbortController();
    running.current = controller;
    setPhase({ kind: "recording", controller });
    try {
      const scored = await scorer.score(cardText(card), controller.signal);
      if (!live.current) return;
      keep(scored);
      setPhase({ kind: "scored", scored });
    } catch (error) {
      if (!live.current) return;
      if (error instanceof DOMException && error.name === "AbortError") return setPhase({ kind: "idle" });
      setPhase({ kind: "failed", failure: error instanceof ScoreError ? error.failure : { kind: "unreadable", details: String(error) } });
    }
  }

  async function allowMic() {
    const result = await openMicrophone();
    if (!result.ok) return setPhase({ kind: "failed", failure: { kind: result.reason } });
    stopStream(result.stream);
    await record(true);
  }

  const words = card.kind === "pair" ? [card.a, card.b] : [{ word: card.text, ipa: card.ipa }];
  const cardScore = phase.kind === "scored" ? score(phase.scored) : null;

  return (
    <div class="part">
      <h3>{p.card(number, count)}</h3>
      <p class="muted small">{card.kind === "pair" ? p.pairHint : p.phraseHint}</p>
      <div class={card.kind === "pair" ? "pair" : ""}>
        {words.map((w) => (
          <div key={w.word} class="model">
            <p class="sentence" lang="en">{w.word}</p>
            {w.ipa && <p class="ipa muted">/{w.ipa}/</p>}
            <div class="actions">
              <button type="button" aria-label={p.listenLabel(w.word)} onClick={() => void voice.play(w.word, false)}>▶ {p.listen}</button>
              <button type="button" aria-label={p.slowLabel(w.word)} onClick={() => void voice.play(w.word, true)}>🐢 {p.slow}</button>
            </div>
          </div>
        ))}
      </div>

      {phase.kind === "explain-mic" ? (
        <div class="notice">
          <h3>{strings.micTitle}</h3>
          <p>{strings.micBody}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => void allowMic()}>{strings.micAllow}</button>
            <button type="button" onClick={() => setPhase({ kind: "idle" })}>{strings.cancel}</button>
          </div>
        </div>
      ) : phase.kind === "recording" ? (
        <div class="notice" aria-live="polite">
          <p class="listening">{strings.listening}</p>
          <div class="actions">
            <button type="button" onClick={() => phase.controller.abort()}>{strings.cancel}</button>
          </div>
        </div>
      ) : (
        <div class="actions">
          {phase.kind === "scored" ? (
            <>
              <button type="button" class="primary" onClick={next}>{last ? p.finish : p.next}</button>
              <button type="button" onClick={() => void record()}>{p.repeat}</button>
            </>
          ) : (
            <button type="button" class="primary" onClick={() => void record()}>{p.record}</button>
          )}
        </div>
      )}

      {phase.kind === "failed" && <Failure failure={phase.failure} signIn={signIn} />}
      {phase.kind === "scored" && (
        <div class="result" aria-live="polite">
          <p class={cardScore === null ? "muted" : ""}>{cardScore === null ? p.noCardScore : p.cardScore(cardScore)}</p>
          <p class="muted" lang="en">{strings.heard(phase.scored.attempt.recognizedText)}</p>
          <WordScores scored={phase.scored} />
        </div>
      )}
    </div>
  );
}

/** Each word's phonemes with their scores; weak ones highlighted. */
function WordScores({ scored }: { scored: Scored }) {
  const weak = new Set(weakPhonemes(scored.attempt).map((w) => w.phoneme));
  return (
    <ul class="word-scores">
      {scored.attempt.words.map((w, i) => (
        <li key={i}>
          <span lang="en">{w.word}</span> <span class="muted small">{Math.round(w.accuracy)}</span>{" "}
          <span class="ipa">
            {w.phonemes.map((ph, j) => (
              <span key={j} class={weak.has(ph) ? "weak" : ""} title={String(Math.round(ph.accuracy))}>
                {ph.phoneme}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Result({ body, code, back }: { body: PracticeResponse; code: string; back: () => void }) {
  const p = strings.practice;
  const { session, promotion } = body;
  const view = body.targets.find((t) => t.code === code);
  const threshold = view?.threshold;
  return (
    <div class="result">
      <p>{session.score !== null && threshold !== undefined ? p.sessionScore(session.score, threshold) : session.score !== null ? String(session.score) : p.noSessionScore}</p>
      {session.indicative && (
        <p class="small">
          {p.indicativeEvidence(session.indicative.selfAssessment === "good", session.indicative.claudeAgrees === true, session.indicative.indicator)}
        </p>
      )}
      {promotion ? (
        <p class="notice good">{promotion.to === "consolidating" ? p.finished : p.promoted(strings.targets.rungs[promotion.to] ?? promotion.to)}</p>
      ) : (
        <p>{session.passed ? p.passed : p.notPassed}</p>
      )}
      <div class="actions">
        <button type="button" class="primary" onClick={back}>{p.back}</button>
      </div>
    </div>
  );
}

function ProblemCard(props: { problem: Exclude<PracticeResult, { kind: "ok" }>; signIn: string; retry: () => void; back: () => void }) {
  const { problem, signIn, retry, back } = props;
  const f = strings.practice.failure;
  const message =
    problem.kind === "error"
      ? problem.error === "not_active" || problem.error === "daily_limit"
        ? f[problem.error]
        : f.server(problem.status)
      : f[problem.kind];
  return (
    <div class="problem notice" role="alert">
      <p>{message}</p>
      <div class="actions">
        {problem.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
        {!(problem.kind === "error" && problem.error === "not_active") && <button type="button" onClick={retry}>{strings.retry}</button>}
        <button type="button" onClick={back}>{strings.practice.back}</button>
      </div>
    </div>
  );
}
