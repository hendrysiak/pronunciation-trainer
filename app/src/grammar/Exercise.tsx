import {
  closedVerdict,
  filledSentence,
  MAX_GRAMMAR_ANSWER,
  type AttemptSubmission,
  type GrammarAnswer,
  type GrammarExercise,
  type GrammarItem,
  type GrammarPracticeResponse,
  type GrammarVerdict,
} from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { strings } from "../strings";
import { GapSentence, Options } from "./Question";
import { Pronunciation, SENTENCE_SECONDS, Speak, spokenAnswer, type Speech } from "./Speech";

/** The rule in Polish with contrasting examples; folded away once the Learner has practised it. */
export function Rule({ item, open }: { item: GrammarItem; open: boolean }) {
  const t = strings.grammar.practice;
  return (
    <details class="rule" open={open}>
      <summary>{t.rule}</summary>
      <p lang="pl">{item.explanation}</p>
      <ul class="mistakes" lang="en">
        {item.examples.map((x) => (
          <li key={x.wrong}>
            <Line right={false} text={x.wrong} label={t.wrongForm} />
            <Line right text={x.right} label={t.rightForm} />
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Line({ right, text, label }: { right: boolean; text: string; label: string }) {
  return (
    <p lang="en"><span class={`mark ${right ? "good" : "weak"}`} role="img" aria-label={label}>{right ? "✓" : "✗"}</span> {text}</p>
  );
}

type Stage =
  | { kind: "asking" }
  /** Said aloud, not checked yet. */
  | { kind: "heard"; answer: string }
  | { kind: "judging"; answer: string }
  /** Claude gave no verdict: the Learner compares the answers. */
  | { kind: "unjudged"; answer: string; problem: ApiProblem }
  | { kind: "judged"; answer: string; verdict: GrammarVerdict; judged: boolean | null };

/**
 * One exercise, from the question to the verdict and why. With `speech` the
 * answer is said aloud: the Learner sees what was heard before it is checked,
 * so a misheard sentence can be said again.
 */
export function Exercise(props: {
  exercise: GrammarExercise;
  judge: (answer: string) => Promise<ApiResult<GrammarVerdict>>;
  speech?: Speech | undefined;
  signIn: string;
  nextLabel: string;
  /** `correct` is the verdict, or the Learner's own when Claude gave none. */
  next: (answer: GrammarAnswer, correct: boolean) => void;
}) {
  const { exercise, judge, speech, signIn, nextLabel, next } = props;
  const t = strings.grammar.practice;
  const s = strings.grammar.speaking;
  const { kind, prompt, options, cue, why } = exercise;
  // Correcting a sentence starts from it: less to type on a phone.
  const [typed, setTyped] = useState(kind === "correct" ? prompt : "");
  const [stage, setStage] = useState<Stage>({ kind: "asking" });
  const [spoken, setSpoken] = useState<AttemptSubmission[]>([]);
  const whole = (answer: string) => (kind === "choice" || kind === "gap" ? filledSentence({ prompt }, answer) : answer);

  async function answered(answer: string) {
    const closed = closedVerdict(exercise, answer);
    if (closed !== null) return setStage({ kind: "judged", answer, verdict: { correct: closed, feedback: closed ? "" : why }, judged: null });
    setStage({ kind: "judging", answer });
    const result = await judge(answer);
    setStage(result.kind === "ok" ? { kind: "judged", answer, verdict: result.body, judged: result.body.correct } : { kind: "unjudged", answer, problem: result });
  }

  const submit = () => {
    if (typed.trim() !== "") void answered(typed);
  };

  return (
    <>
      <p class="muted small">{exercise.instruction}</p>
      <GapSentence prompt={prompt} />
      {cue && <p>{t.cue} <strong lang="en">{cue}</strong></p>}
      {speech && (stage.kind === "asking" || stage.kind === "heard") && (
        <>
          {stage.kind === "asking" ? <p class="muted small">{s.hint}</p> : <p>{s.heard} <span lang="en">{stage.answer}</span></p>}
          <Speak
            speech={speech}
            signIn={signIn}
            seconds={SENTENCE_SECONDS}
            label={stage.kind === "asking" ? s.speak : s.again}
            next={stage.kind === "heard" && <button type="button" class="primary" onClick={() => void answered(stage.answer)}>{t.check}</button>}
            heard={(attempts) => {
              setSpoken(attempts);
              setStage({ kind: "heard", answer: spokenAnswer(attempts) });
            }}
          />
        </>
      )}
      {stage.kind === "asking" && (
        <>
          {speech ? null : options ? (
            <Options id={prompt} options={options} answer={(o) => void answered(o)} />
          ) : (
            <form
              class="written"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <textarea
                ref={(el) => {
                  if (el && document.activeElement !== el) el.focus();
                }}
                rows={kind === "gap" ? 1 : 3}
                lang="en"
                aria-label={strings.grammar.check.answerLabel}
                maxLength={MAX_GRAMMAR_ANSWER}
                autocomplete="off"
                autocapitalize={kind === "gap" ? "off" : "sentences"}
                autocorrect="off"
                spellcheck={false}
                enterkeyhint="done"
                value={typed}
                onInput={(e) => setTyped(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.isComposing) return;
                  e.preventDefault();
                  submit();
                }}
              />
              <button type="submit" class="primary" disabled={typed.trim() === ""}>{t.check}</button>
            </form>
          )}
          <div class="actions">
            <button type="button" class="link" onClick={() => void answered("")}>{strings.grammar.check.notSure}</button>
          </div>
        </>
      )}
      {stage.kind === "judging" && (
        <>
          <p lang="en">{whole(stage.answer)}</p>
          <p aria-busy="true">{t.judging}</p>
        </>
      )}
      {stage.kind === "unjudged" && (
        <>
          <Failure problem={stage.problem} signIn={signIn} retry={() => void answered(stage.answer)} text={t.judgeFailed} />
          <div class="mistakes">
            <p lang="en">{t.yourAnswer} {whole(stage.answer)}</p>
            <Line right text={whole(exercise.answer)} label={t.rightForm} />
          </div>
          <p class="tip" lang="pl">{why}</p>
          <p>{t.compare}</p>
          <div class="actions">
            <button type="button" onClick={() => next({ exercise, answer: stage.answer, judged: true }, true)}>{t.mineRight}</button>
            <button type="button" onClick={() => next({ exercise, answer: stage.answer, judged: false }, false)}>{t.mineWrong}</button>
          </div>
        </>
      )}
      {stage.kind === "judged" && (
        <>
          <div role="status">
            <p class={`verdict ${stage.verdict.correct ? "good" : "weak"}`}>{stage.verdict.correct ? t.right : t.wrong}</p>
            <div class="mistakes">
              {stage.answer.trim() !== "" && <Line right={stage.verdict.correct} text={whole(stage.answer)} label={t.yourAnswer} />}
              {!stage.verdict.correct && <Line right text={whole(exercise.answer)} label={t.rightForm} />}
            </div>
            {stage.verdict.feedback && <p class="tip" lang="pl">{stage.verdict.feedback}</p>}
          </div>
          {speech && (
            <>
              <button type="button" class="link" onClick={() => void speech.voice.play(whole(exercise.answer), false)}>▶ {s.listen}</button>
              <Pronunciation attempts={spoken} />
            </>
          )}
          <div class="actions">
            <button type="button" class="primary" ref={(el) => el?.focus()} onClick={() => next({ exercise, answer: stage.answer, judged: stage.judged }, stage.verdict.correct)}>{nextLabel}</button>
          </div>
        </>
      )}
    </>
  );
}

/** What failed, why, and another try unless it would fail the same way. */
export function Failure({ problem, signIn, retry, text }: { problem: ApiProblem; signIn: string; retry: () => void; text: string }) {
  const f = strings.grammar.practice.failure;
  const known = problem.kind === "error" && (problem.error === "daily_limit" || problem.error === "not_active") ? problem.error : null;
  return (
    <div class="problem notice" role="alert">
      <p>{text} {problem.kind !== "error" ? f[problem.kind] : known ? f[known] : f.server(problem.status)}</p>
      {!known && (
        <div class="actions">
          {problem.kind === "signed-out" && <a class="button" href={signIn} target="_blank" rel="noopener">{strings.signIn}</a>}
          <button type="button" onClick={retry}>{strings.retry}</button>
        </div>
      )}
    </div>
  );
}

/** What a finished session changed. */
export function Standing({ body: { session, promotion } }: { body: GrammarPracticeResponse }) {
  const t = strings.grammar.practice;
  if (promotion) return <p class="notice good">{t.promoted[promotion.to]}</p>;
  return session && <p>{session.passed ? t.passed : t.notPassed}</p>;
}
