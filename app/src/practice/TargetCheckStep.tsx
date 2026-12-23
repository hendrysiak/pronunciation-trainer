import {
  catalogueItem,
  checkCards,
  checkPrompt,
  loadCatalogue,
  loadExerciseSets,
  SUBMISSION_LIMITS,
  type AttemptSubmission,
  type CheckResponse,
  type DueCheck,
  type SelfAssessment,
} from "@pronunciation-trainer/core";
import { useMemo, useRef, useState } from "preact/hooks";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import setsJson from "../../../content/exercise-sets.v1.json";
import type { ApiProblem } from "../api";
import { requestFeedback } from "../feedback/api";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { submitCheck } from "./api";
import { Card } from "./Card";
import { FreeResponse } from "./FreeResponse";
import type { ModelVoice } from "./model-voice";
import { ProblemCard, SelfRating } from "./Practice";

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

type Stage = { kind: "cards" } | { kind: "self" } | { kind: "sending" } | { kind: "problem"; problem: ApiProblem } | { kind: "done"; body: CheckResponse };

/**
 * One Target Check as a step of the daily plan: two minimal pairs and a
 * sentence, or, after a break, cards or a topic on an active Target's rung. It
 * is sent once at the end; leaving earlier leaves it due.
 */
export function TargetCheckStep(props: {
  due: DueCheck;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  /** Called with what the check changed; null when it was not saved. */
  onDone: (result: CheckResponse | null) => void;
}) {
  const { due, onDone, ...exercise } = props;
  const { apiUrl, signIn } = exercise;
  const c = strings.check;
  const item = catalogueItem(catalogue, due.code);
  const cards = useMemo(() => checkCards(catalogue, sets, due), [due]);
  const prompt = useMemo(() => checkPrompt(sets, due), [due]);
  const checkId = useMemo(() => crypto.randomUUID(), []);
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>({ kind: "cards" });
  const attempts = useRef<AttemptSubmission[]>([]);
  const self = useRef<SelfAssessment | null>(null);
  /** Claude's verdict on an indicative check, kept so that a retry does not ask twice. */
  const verdict = useRef<boolean | null>(null);

  async function send() {
    setStage({ kind: "sending" });
    const recordings = attempts.current.slice(-SUBMISSION_LIMITS.attemptsPerRequest);
    if (item.measure === "indicative" && verdict.current === null) {
      const comment = await requestFeedback(apiUrl, { scope: "session", code: due.code, attempts: recordings });
      if (comment.kind === "ok") verdict.current = comment.body.wentWell;
    }
    const result = await submitCheck(apiUrl, { checkId, code: due.code, attempts: recordings, selfAssessment: self.current, claudeAgrees: verdict.current });
    setStage(result.kind === "ok" ? { kind: "done", body: result.body } : { kind: "problem", problem: result });
  }

  function next() {
    if (index + 1 < cards.length) return setIndex(index + 1);
    if (attempts.current.length === 0) return onDone(null);
    if (item.measure === "indicative") return setStage({ kind: "self" });
    void send();
  }

  const keep = (submissions: AttemptSubmission[]) => attempts.current.push(...submissions.map((s) => ({ ...s, activity: "target-check" as const })));

  return (
    <section class="card practice">
      <h2>{c.title(due.title)}</h2>
      {stage.kind === "cards" && (
        <>
          <p class="muted small">{c.intro[due.status]} {due.early && c.early}</p>
          {prompt !== null && <FreeResponse {...exercise} prompt={prompt} title={strings.practice.prompt(1, 1)} nextLabel={c.finish} item={item} keep={keep} next={next} />}
          {cards[index] && (
            <Card
              key={index}
              {...exercise}
              card={cards[index]!}
              title={strings.practice.card(index + 1, cards.length)}
              nextLabel={index + 1 === cards.length ? c.finish : strings.practice.next}
              item={item}
              keep={(submission) => keep([submission])}
              next={next}
            />
          )}
          <div class="actions">
            <button type="button" onClick={() => onDone(null)}>{strings.plan.skip}</button>
          </div>
        </>
      )}
      {stage.kind === "self" && (
        <SelfRating
          done={(rating) => {
            self.current = rating;
            void send();
          }}
        />
      )}
      {stage.kind === "sending" && <p aria-busy="true">{strings.practice.submitting}</p>}
      {stage.kind === "problem" && (
        <ProblemCard problem={stage.problem} signIn={signIn} retry={() => void send()} backLabel={strings.plan.continue} back={() => onDone(null)} />
      )}
      {stage.kind === "done" && (
        <div class="result">
          {stage.body.check && stage.body.check.score !== null && item.measure === "hard" && <p>{c.score(stage.body.check.score)}</p>}
          <p class={stage.body.check?.passed ? "notice good" : "notice"}>{outcome(stage.body, due)}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => onDone(stage.body)}>{strings.plan.continue}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function outcome({ check, targets }: CheckResponse, due: DueCheck): string {
  const c = strings.check;
  if (!check) return c.unclear;
  if (check.from === "active") {
    if (check.passed) return c.keptActive;
    const rung = targets.find((t) => t.code === check.code)?.rung;
    return rung && rung !== due.rung ? c.movedBack(strings.targets.rungs[rung] ?? rung) : c.sameRung;
  }
  if (!check.passed) return check.to === "active" ? c.active : c.consolidating;
  if (check.from === "mastered") return c.keptMastered;
  return check.to === "mastered" ? c.mastered : c.kept;
}
