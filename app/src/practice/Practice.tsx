import {
  catalogueItem,
  loadCatalogue,
  loadExerciseSets,
  practiceCards,
  SELF_ASSESSMENTS,
  SESSION_CARDS,
  sessionCards,
  SUBMISSION_LIMITS,
  type AttemptSubmission,
  type GrammarTextRequest,
  type PracticeResponse,
  type SelfAssessment,
  type TargetView,
  type TipRecord,
} from "@pronunciation-trainer/core";
import { useMemo, useRef, useState } from "preact/hooks";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import setsJson from "../../../content/exercise-sets.v1.json";
import type { ApiProblem } from "../api";
import { requestFeedback } from "../feedback/api";
import { answerLines } from "../grammar/queue";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { submitPractice, type PracticeResult } from "./api";
import { Card } from "./Card";
import { FreeResponse } from "./FreeResponse";
import type { ModelVoice } from "./model-voice";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

type Stage =
  | { kind: "cards" }
  | { kind: "self" }
  | { kind: "sending" }
  | { kind: "problem"; problem: Exclude<PracticeResult, { kind: "ok" }> }
  | { kind: "done"; body: PracticeResponse };

/**
 * One Targeted Practice session on the Target's rung: a few pairs, sentences or
 * lines to shadow, or topics to speak about, each recorded and scored on the
 * Target's sounds, with a tip from Claude. At the end the session is sent once;
 * the server scores it again and may move the Target up.
 */
export function Practice(props: {
  target: TargetView;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  /** Has Claude check the grammar of a free answer. */
  analyse: (text: GrammarTextRequest) => void;
  /** True as a step of the daily plan: leaving goes on with the plan. */
  inPlan?: boolean;
  /** Called with where the session left the Targets; null when no session was saved. */
  onDone: (targets: TargetView[] | null) => void;
}) {
  const { target, apiUrl, signIn, scorer, voice, analyse, inPlan = false, onDone } = props;
  const backLabel = inPlan ? strings.plan.continue : strings.practice.back;
  const p = strings.practice;
  const item = catalogueItem(catalogue, target.code);
  // On the last rung a session is a few topics to speak about instead of cards.
  const { cards, prompts } = useMemo(() => {
    const part = <T,>(all: readonly T[]) => sessionCards(all, target.sessionCount, SESSION_CARDS[target.rung]);
    return {
      cards: part(practiceCards(catalogue, sets, target.code, target.rung)),
      prompts: target.rung === "free-response" ? part(sets.items[target.code]?.prompts ?? []) : [],
    };
  }, [target.code, target.rung, target.sessionCount]);
  const count = cards.length + prompts.length;
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>({ kind: "cards" });
  /** Kept for a retry. */
  const [selfAssessment, setSelfAssessment] = useState<SelfAssessment | null>(null);
  const attempts = useRef<AttemptSubmission[]>([]);
  /** The latest answer to the current topic: repeats say the same thing again, so only one is checked for grammar. */
  const answer = useRef<AttemptSubmission[]>([]);
  /** Claude's comment on an indicative session. */
  const comment = useRef<TipRecord | null>(null);

  async function send(self: SelfAssessment | null) {
    setStage({ kind: "sending" });
    // Repeats can add up: the latest recordings, within one request's limit.
    const recordings = attempts.current.slice(-SUBMISSION_LIMITS.attemptsPerRequest);
    // An indicative session needs Claude's comment too. It is asked for without the
    // self-assessment, so the two stay independent; a retry does not ask twice.
    if (item.measure === "indicative" && !comment.current) {
      const asked = await requestFeedback(apiUrl, { scope: "session", code: target.code, attempts: recordings });
      if (asked.kind === "ok") comment.current = asked.body;
    }
    const result = await submitPractice(apiUrl, {
      sessionId,
      code: target.code,
      attempts: recordings,
      selfAssessment: self,
      claudeAgrees: comment.current?.wentWell ?? null,
    });
    setStage(result.kind === "ok" ? { kind: "done", body: result.body } : { kind: "problem", problem: result });
  }

  function next() {
    const spoken = prompts[index] ? answerLines(prompts[index], answer.current) : null;
    if (spoken) analyse({ id: `${sessionId}-${index}`, source: "practice", lines: spoken });
    answer.current = [];
    if (index + 1 < count) return setIndex(index + 1);
    if (attempts.current.length === 0) return onDone(null);
    if (item.measure === "indicative") return setStage({ kind: "self" });
    void send(null);
  }

  const nextLabel = index + 1 === count ? p.finish : p.next;

  return (
    <section class="card practice">
      <h2>{p.title(target.title)}</h2>
      {stage.kind === "cards" && prompts[index] && (
        <FreeResponse
          key={index}
          prompt={prompts[index]!}
          title={p.prompt(index + 1, count)}
          nextLabel={nextLabel}
          item={item}
          apiUrl={apiUrl}
          scorer={scorer}
          signIn={signIn}
          keep={(submissions) => {
            answer.current = submissions;
            attempts.current.push(...submissions);
          }}
          next={next}
        />
      )}
      {stage.kind === "cards" && cards[index] && (
        <Card
          key={index}
          card={cards[index]!}
          title={p.card(index + 1, count)}
          nextLabel={nextLabel}
          item={item}
          apiUrl={apiUrl}
          scorer={scorer}
          voice={voice}
          signIn={signIn}
          keep={(submission) => attempts.current.push(submission)}
          next={next}
        />
      )}
      {stage.kind === "cards" && (
        <div class="actions">
          <button type="button" onClick={() => onDone(null)}>{inPlan ? strings.plan.skip : p.leave}</button>
        </div>
      )}
      {stage.kind === "self" && (
        <SelfRating done={(self) => {
          setSelfAssessment(self);
          void send(self);
        }} />
      )}
      {stage.kind === "sending" && <p aria-busy="true">{p.submitting}</p>}
      {stage.kind === "problem" && (
        <ProblemCard
          problem={stage.problem}
          signIn={signIn}
          retry={() => void send(selfAssessment)}
          backLabel={backLabel}
          back={() => onDone(null)}
        />
      )}
      {stage.kind === "done" && <Result body={stage.body} code={target.code} comment={comment.current?.tip ?? null} backLabel={backLabel} back={() => onDone(stage.body.targets)} />}
    </section>
  );
}

/** The Learner's own judgement at the end of an indicative Target's session or check. */
export function SelfRating({ done }: { done: (selfAssessment: SelfAssessment) => void }) {
  const p = strings.practice;
  const [picked, setPicked] = useState<SelfAssessment | null>(null);
  return (
    <div class="part">
      <h3>{p.selfTitle}</h3>
      <p class="muted small">{p.selfHint}</p>
      <div class="scale">
        {SELF_ASSESSMENTS.map((s) => (
          <button key={s} type="button" aria-pressed={picked === s} onClick={() => setPicked(s)}>
            {p.selfOptions[s]}
          </button>
        ))}
      </div>
      <div class="actions">
        <button type="button" class="primary" disabled={picked === null} onClick={() => picked && done(picked)}>
          {p.finish}
        </button>
      </div>
    </div>
  );
}

function Result({ body, code, comment, backLabel, back }: { body: PracticeResponse; code: string; comment: string | null; backLabel: string; back: () => void }) {
  const p = strings.practice;
  const { session, promotion } = body;
  const view = body.targets.find((t) => t.code === code);
  const threshold = view?.threshold;
  return (
    <div class="result">
      <p>{session.score !== null && threshold !== undefined ? p.sessionScore(session.score, threshold) : session.score !== null ? String(session.score) : p.noSessionScore}</p>
      {session.indicative && (
        <p class="small">
          {p.indicativeEvidence(session.indicative.selfAssessment === "good", session.indicative.claudeAgrees, session.indicative.indicator)}
        </p>
      )}
      {comment && <p class="tip" lang="pl">{comment}</p>}
      {promotion ? (
        <p class="notice good">{promotion.to === "consolidating" ? p.finished : p.promoted(strings.targets.rungs[promotion.to] ?? promotion.to)}</p>
      ) : (
        <p>{session.passed ? p.passed : p.notPassed}</p>
      )}
      <div class="actions">
        <button type="button" class="primary" onClick={back}>{backLabel}</button>
      </div>
    </div>
  );
}

/** Why a session or check was not saved; one the server will never take has no retry. */
export function ProblemCard(props: { problem: ApiProblem; signIn: string; retry: () => void; backLabel: string; back: () => void }) {
  const { problem, signIn, retry, backLabel, back } = props;
  const f = strings.practice.failure;
  const message =
    problem.kind === "error"
      ? problem.error === "not_active" || problem.error === "not_due" || problem.error === "daily_limit"
        ? f[problem.error]
        : f.server(problem.status)
      : f[problem.kind];
  return (
    <div class="problem notice" role="alert">
      <p>{message}</p>
      <div class="actions">
        {problem.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
        {!(problem.kind === "error" && (problem.error === "not_active" || problem.error === "not_due")) && <button type="button" onClick={retry}>{strings.retry}</button>}
        <button type="button" onClick={back}>{backLabel}</button>
      </div>
    </div>
  );
}
