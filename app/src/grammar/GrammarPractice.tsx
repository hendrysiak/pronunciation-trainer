import {
  GRAMMAR_CHECK_ITEMS,
  grammarItem,
  type DueGrammarCheck,
  type ExerciseRung,
  type GrammarAnswer,
  type GrammarExercise,
  type GrammarPracticeResponse,
  type GrammarTargetCheckResponse,
  type GrammarTargetView,
  type TargetCheck,
} from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiResult } from "../api";
import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import { SavingNote } from "../conversation/SavingNote";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { judgeAnswer, loadExercises, submitGrammarPractice, submitTargetCheck } from "./api";
import { Exercise, Failure, Rule, Standing } from "./Exercise";
import { FreeUse } from "./FreeUse";
import { grammarCatalogue } from "./GrammarView";
import { useRecordings } from "./Speech";

/** What to do: a session of an active Grammar Target on its rung, or a due Target Check. */
export type GrammarTask = { kind: "practice"; target: GrammarTargetView } | { kind: "check"; check: DueGrammarCheck };

/** A saved session or check. */
export interface GrammarOutcome {
  /** Null after a session. */
  check: TargetCheck | null;
}

export interface GrammarTaskProps {
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  /** True as a step of the daily plan: leaving goes on with the plan. */
  inPlan?: boolean;
  /** Called with what was saved; null when nothing was. */
  onDone: (outcome: GrammarOutcome | null) => void;
}

/** One session of a Grammar Target, or a Target Check of one that finished the ladder. */
export function GrammarPractice({ task, ...props }: GrammarTaskProps & { task: GrammarTask }) {
  const t = strings.grammar.practice;
  const { apiUrl } = props;
  if (task.kind === "check") {
    const { code, title, status, early } = task.check;
    return (
      <Session
        {...props}
        code={code}
        title={strings.check.title(title)}
        intro={`${strings.grammar.parked.intro[status]}${early ? ` ${strings.check.early}` : ""}`}
        rung="say"
        count={GRAMMAR_CHECK_ITEMS}
        activity="target-check"
        openRule={false}
        submit={(id, answers) => submitTargetCheck(apiUrl, { id, code, answers })}
        outcome={({ check }) => ({ check })}
        result={(body: GrammarTargetCheckResponse) => <CheckResult check={body.check} />}
      />
    );
  }
  const { target } = task;
  if (target.rung === "use") return <FreeUse {...props} target={target} />;
  const rung = target.rung;
  return (
    <Session
      {...props}
      code={target.code}
      title={target.title}
      intro={strings.targets.rung(target.rungNumber, target.rungCount, strings.grammar.rungs[rung])}
      rung={rung}
      activity="targeted-practice"
      openRule={target.isNew}
      submit={(id, answers) => submitGrammarPractice(apiUrl, { id, code: target.code, rung, answers })}
      outcome={() => ({ check: null })}
      result={(body: GrammarPracticeResponse) => (
        <>
          {body.session && <p>{t.score(body.session.correct, body.session.total)}</p>}
          <Standing body={body} />
        </>
      )}
    />
  );
}

/**
 * Exercises one after another. It opens with the rule in Polish while Claude
 * writes them; after each answer the Learner sees whether it was right and why.
 * The answers are sent once, at the end. On the rung "say" they are said aloud.
 */
function Session<T>(
  props: GrammarTaskProps & {
    code: string;
    title: string;
    intro: string;
    rung: ExerciseRung;
    /** At most this many exercises. */
    count?: number;
    activity: "targeted-practice" | "target-check";
    openRule: boolean;
    submit: (id: string, answers: GrammarAnswer[]) => Promise<ApiResult<T>>;
    outcome: (body: T) => GrammarOutcome;
    result: (body: T) => ComponentChildren;
  },
) {
  const { code, title, intro, rung, count, activity, openRule, submit, outcome, result, apiUrl, signIn, scorer, voice, save, inPlan = false, onDone } = props;
  const t = strings.grammar.practice;
  const item = grammarItem(grammarCatalogue, code);
  const id = useMemo(() => crypto.randomUUID(), []);
  const [loaded, setLoaded] = useState<ApiResult<GrammarExercise[]> | "loading">("loading");
  const [load, setLoad] = useState(0);
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<GrammarAnswer[]>([]);
  const [saved, setSaved] = useState<ApiResult<T> | "saving">("saving");
  const recordings = useRecordings(save, id);
  const spoken = rung === "say";

  useEffect(() => {
    let live = true;
    setLoaded("loading");
    void loadExercises(apiUrl, code, rung).then((r) => live && setLoaded(r));
    return () => {
      live = false;
    };
  }, [apiUrl, code, rung, load]);

  // The rule is long and the button that opened it far down the page: start at the top each time.
  const card = useRef<HTMLElement>(null);
  useEffect(() => card.current?.scrollIntoView(), [started]);

  async function send(all: GrammarAnswer[]) {
    setSaved("saving");
    setSaved(await submit(id, all));
  }

  const exercises = loaded !== "loading" && loaded.kind === "ok" ? loaded.body.slice(0, count) : null;
  const exercise = exercises?.[answers.length];
  const leave = (label: string) => (
    <div class="actions">
      <button type="button" class="link" onClick={() => onDone(null)}>{label}</button>
    </div>
  );

  function next(answer: GrammarAnswer) {
    const all = [...answers, answer];
    setAnswers(all);
    if (all.length === exercises!.length) void send(all);
  }

  return (
    <section class="card check-card" ref={card}>
      <h2>{title}</h2>
      {!started || !exercises ? (
        <>
          <p class="muted small">{intro}</p>
          <Rule item={item} open={openRule} />
          {loaded === "loading" ? (
            <p aria-busy="true">{t.loading}</p>
          ) : loaded.kind !== "ok" ? (
            <Failure problem={loaded} signIn={signIn} retry={() => setLoad((n) => n + 1)} text={t.itemsFailed} />
          ) : null}
          <div class="actions">
            <button type="button" class="primary" disabled={!exercises} onClick={() => setStarted(true)}>{t.start}</button>
            <button type="button" class="link" onClick={() => onDone(null)}>{inPlan ? strings.plan.skip : t.back}</button>
          </div>
        </>
      ) : exercise ? (
        <>
          <progress max={exercises.length} value={answers.length} aria-label={t.progressLabel} />
          <Exercise
            key={answers.length}
            exercise={exercise}
            judge={(answer) => judgeAnswer(apiUrl, code, exercise, answer, spoken)}
            speech={spoken ? { scorer, voice, activity, keep: recordings.keep } : undefined}
            signIn={signIn}
            nextLabel={answers.length + 1 === exercises.length ? t.finish : t.next}
            next={next}
          />
          {leave(inPlan ? strings.plan.skip : t.stop)}
        </>
      ) : saved === "saving" ? (
        <p aria-busy="true">{t.saving}</p>
      ) : saved.kind === "ok" ? (
        <div class="result">
          {result(saved.body)}
          <SavingNote status={recordings.status} retry={recordings.retry} />
          <div class="actions">
            <button type="button" class="primary" onClick={() => onDone(outcome(saved.body))}>{inPlan ? strings.plan.continue : t.back}</button>
          </div>
        </div>
      ) : (
        <>
          <Failure problem={saved} signIn={signIn} retry={() => void send(answers)} text={t.saveFailed} />
          {leave(inPlan ? strings.plan.continue : t.leave)}
        </>
      )}
    </section>
  );
}

function CheckResult({ check }: { check: TargetCheck }) {
  const c = strings.check;
  const outcome = check.passed
    ? check.from === "mastered" ? c.keptMastered : check.to === "mastered" ? c.mastered : c.kept
    : check.to === "active" ? strings.grammar.parked.active : c.consolidating;
  return (
    <>
      {check.score !== null && <p>{strings.grammar.parked.score(check.score)}</p>}
      <p class={check.passed ? "notice good" : "notice"}>{outcome}</p>
    </>
  );
}
