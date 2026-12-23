import {
  closedVerdict,
  filledSentence,
  grammarItem,
  MAX_GRAMMAR_ANSWER,
  type GrammarAnswer,
  type GrammarExercise,
  type GrammarItem,
  type GrammarPracticeResponse,
  type GrammarTargetView,
  type GrammarVerdict,
  type WrittenRung,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { strings } from "../strings";
import { judgeAnswer, loadExercises, submitGrammarPractice } from "./api";
import { grammarCatalogue } from "./GrammarView";
import { GapSentence, Options } from "./Question";

/**
 * One session of a Grammar Target on a written rung. It opens with the rule in
 * Polish while Claude writes the exercises; after each answer the Learner sees
 * whether it was right and why. The session is sent once, at the end.
 */
export function GrammarPractice(props: { target: GrammarTargetView; apiUrl: string; signIn: string; onDone: () => void }) {
  const { target, apiUrl, signIn, onDone } = props;
  const t = strings.grammar.practice;
  const { code } = target;
  // A Target past the written rungs waits and cannot be practised.
  const rung = target.rung as WrittenRung;
  const item = grammarItem(grammarCatalogue, code);
  const id = useMemo(() => crypto.randomUUID(), []);
  const [loaded, setLoaded] = useState<ApiResult<GrammarExercise[]> | "loading">("loading");
  const [load, setLoad] = useState(0);
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<GrammarAnswer[]>([]);
  const [saved, setSaved] = useState<ApiResult<GrammarPracticeResponse> | "saving">("saving");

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

  async function save(all: GrammarAnswer[]) {
    setSaved("saving");
    setSaved(await submitGrammarPractice(apiUrl, { id, code, rung, answers: all }));
  }

  const exercises = loaded !== "loading" && loaded.kind === "ok" ? loaded.body : null;
  const exercise = exercises?.[answers.length];

  function next(answer: GrammarAnswer) {
    const all = [...answers, answer];
    setAnswers(all);
    if (all.length === exercises!.length) void save(all);
  }

  return (
    <section class="card check-card" ref={card}>
      <h2>{target.title}</h2>
      {!started || !exercises ? (
        <>
          <p class="muted small">{strings.targets.rung(target.rungNumber, target.rungCount, strings.grammar.rungs[rung])}</p>
          <Rule item={item} open={target.isNew} />
          {loaded === "loading" ? (
            <p aria-busy="true">{t.loading}</p>
          ) : loaded.kind !== "ok" ? (
            <Failure problem={loaded} signIn={signIn} retry={() => setLoad((n) => n + 1)} text={t.itemsFailed} />
          ) : null}
          <div class="actions">
            <button type="button" class="primary" disabled={!exercises} onClick={() => setStarted(true)}>{t.start}</button>
            <button type="button" class="link" onClick={onDone}>{t.back}</button>
          </div>
        </>
      ) : exercise ? (
        <>
          <progress max={exercises.length} value={answers.length} aria-label={t.progressLabel} />
          <Question
            key={answers.length}
            exercise={exercise}
            judge={(answer) => judgeAnswer(apiUrl, code, exercise, answer)}
            signIn={signIn}
            nextLabel={answers.length + 1 === exercises.length ? t.finish : t.next}
            next={next}
          />
          <div class="actions">
            <button type="button" class="link" onClick={onDone}>{t.stop}</button>
          </div>
        </>
      ) : saved === "saving" ? (
        <p aria-busy="true">{t.saving}</p>
      ) : saved.kind === "ok" ? (
        <Result body={saved.body} onDone={onDone} />
      ) : (
        <>
          <Failure problem={saved} signIn={signIn} retry={() => void save(answers)} text={t.saveFailed} />
          <div class="actions">
            <button type="button" class="link" onClick={onDone}>{t.leave}</button>
          </div>
        </>
      )}
    </section>
  );
}

/** The rule in Polish with contrasting examples; folded away once the Learner has practised it. */
function Rule({ item, open }: { item: GrammarItem; open: boolean }) {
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

function Line({ right, text, label }: { right: boolean; text: string; label: string }) {
  return (
    <p lang="en"><span class={`mark ${right ? "good" : "weak"}`} role="img" aria-label={label}>{right ? "✓" : "✗"}</span> {text}</p>
  );
}

type Stage =
  | { kind: "asking" }
  | { kind: "judging"; answer: string }
  /** Claude gave no verdict: the Learner compares the answers. */
  | { kind: "unjudged"; answer: string; problem: ApiProblem }
  | { kind: "judged"; answer: string; verdict: GrammarVerdict; judged: boolean | null };

function Question(props: {
  exercise: GrammarExercise;
  judge: (answer: string) => Promise<ApiResult<GrammarVerdict>>;
  signIn: string;
  nextLabel: string;
  next: (answer: GrammarAnswer) => void;
}) {
  const { exercise, judge, signIn, nextLabel, next } = props;
  const t = strings.grammar.practice;
  const { kind, prompt, options, cue, why } = exercise;
  // Correcting a sentence starts from it: less to type on a phone.
  const [typed, setTyped] = useState(kind === "correct" ? prompt : "");
  const [stage, setStage] = useState<Stage>({ kind: "asking" });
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
      {stage.kind === "asking" && (
        <>
          {options ? (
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
            <button type="button" onClick={() => next({ exercise, answer: stage.answer, judged: true })}>{t.mineRight}</button>
            <button type="button" onClick={() => next({ exercise, answer: stage.answer, judged: false })}>{t.mineWrong}</button>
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
          <div class="actions">
            <button type="button" class="primary" ref={(el) => el?.focus()} onClick={() => next({ exercise, answer: stage.answer, judged: stage.judged })}>{nextLabel}</button>
          </div>
        </>
      )}
    </>
  );
}

function Result({ body, onDone }: { body: GrammarPracticeResponse; onDone: () => void }) {
  const t = strings.grammar.practice;
  const { session, promotion } = body;
  return (
    <div class="result">
      <p>{t.score(session.correct, session.total)}</p>
      {promotion ? (
        <p class="notice good">{promotion.to === "correct" ? t.promoted : t.finishedWritten}</p>
      ) : (
        <p>{session.passed ? t.passed : t.notPassed}</p>
      )}
      <div class="actions">
        <button type="button" class="primary" onClick={onDone}>{t.back}</button>
      </div>
    </div>
  );
}

/** What failed, why, and another try unless it would fail the same way. */
function Failure({ problem, signIn, retry, text }: { problem: ApiProblem; signIn: string; retry: () => void; text: string }) {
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
