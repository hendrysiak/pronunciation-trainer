import {
  grammarItem,
  MIN_USES,
  RESPONSE_SECONDS,
  type AttemptSubmission,
  type GrammarPracticeResponse,
  type GrammarQuestion,
  type GrammarRecord,
  type GrammarTargetView,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { SavingNote } from "../conversation/SavingNote";
import { strings } from "../strings";
import { analyseText, loadQuestions, submitGrammarPractice } from "./api";
import { Failure, Line, Rule, Standing } from "./Exercise";
import type { GrammarTaskProps } from "./GrammarPractice";
import { grammarCatalogue } from "./GrammarView";
import { answerLines } from "./queue";
import { Pronunciation, Speak, transcript, useRecordings } from "./Speech";

type Finish =
  | { kind: "working" }
  | { kind: "failed"; problem: ApiProblem; text: string }
  | { kind: "done"; analysis: GrammarRecord; body: GrammarPracticeResponse };

/**
 * The last rung: questions that need the trained form, answered in free speech.
 * Claude then goes through the answers as it does through a conversation, and
 * the session is scored from what it found.
 */
export function FreeUse({ target, apiUrl, signIn, scorer, voice, save, inPlan = false, onDone }: GrammarTaskProps & { target: GrammarTargetView }) {
  const t = strings.grammar.practice;
  const s = strings.grammar.speaking;
  const { code } = target;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [loaded, setLoaded] = useState<ApiResult<GrammarQuestion[]> | "loading">("loading");
  const [load, setLoad] = useState(0);
  const [started, setStarted] = useState(false);
  /** The latest answer to each question so far. */
  const [answers, setAnswers] = useState<AttemptSubmission[][]>([]);
  const [current, setCurrent] = useState<AttemptSubmission[] | null>(null);
  const [finish, setFinish] = useState<Finish>({ kind: "working" });
  /** Kept, so that a retry does not ask Claude again. */
  const analysis = useRef<GrammarRecord | null>(null);
  const recordings = useRecordings(save, id);
  // What is said here is natural speech, so its sounds feed the Error Profile, like a conversation's.
  const speech = { scorer, voice, activity: "free-practice" as const, keep: recordings.keep };

  useEffect(() => {
    let live = true;
    setLoaded("loading");
    void loadQuestions(apiUrl, code).then((r) => live && setLoaded(r));
    return () => {
      live = false;
    };
  }, [apiUrl, code, load]);

  const card = useRef<HTMLElement>(null);
  useEffect(() => card.current?.scrollIntoView(), [started]);

  const questions = loaded !== "loading" && loaded.kind === "ok" ? loaded.body : null;
  const question = questions?.[answers.length];

  async function send(all: AttemptSubmission[][]) {
    setFinish({ kind: "working" });
    if (!analysis.current) {
      const lines = all.flatMap((attempts, i) => answerLines(questions![i]!.prompt, attempts) ?? []);
      const result = await analyseText(apiUrl, { id, source: "practice", lines });
      if (result.kind !== "ok") return setFinish({ kind: "failed", problem: result, text: s.analysisFailed });
      analysis.current = result.body;
    }
    const result = await submitGrammarPractice(apiUrl, { id, code, rung: "use" });
    setFinish(result.kind === "ok" ? { kind: "done", analysis: analysis.current, body: result.body } : { kind: "failed", problem: result, text: t.saveFailed });
  }

  function next() {
    const all = [...answers, current!];
    setAnswers(all);
    setCurrent(null);
    if (all.length === questions!.length) void send(all);
  }

  return (
    <section class="card check-card" ref={card}>
      <h2>{target.title}</h2>
      {!started || !questions ? (
        <>
          <p class="muted small">{strings.targets.rung(target.rungNumber, target.rungCount, strings.grammar.rungs.use)}</p>
          <p>{s.useIntro}</p>
          <Rule item={grammarItem(grammarCatalogue, code)} open={false} />
          {loaded === "loading" ? (
            <p aria-busy="true">{s.loadingQuestions}</p>
          ) : loaded.kind !== "ok" ? (
            <Failure problem={loaded} signIn={signIn} retry={() => setLoad((n) => n + 1)} text={s.questionsFailed} />
          ) : null}
          <div class="actions">
            <button type="button" class="primary" disabled={!questions} onClick={() => setStarted(true)}>{t.start}</button>
            <button type="button" class="link" onClick={() => onDone(null)}>{inPlan ? strings.plan.skip : t.back}</button>
          </div>
        </>
      ) : question ? (
        <>
          <progress max={questions.length} value={answers.length} aria-label={t.progressLabel} />
          <p class="muted small">{question.instruction} {s.upTo(RESPONSE_SECONDS)}</p>
          <p class="sentence" lang="en">{question.prompt}</p>
          {current && <p>{s.heard} <span lang="en">{transcript(current)}</span></p>}
          <Speak
            key={answers.length}
            speech={speech}
            signIn={signIn}
            seconds={RESPONSE_SECONDS}
            label={current ? s.again : s.speak}
            next={current && <button type="button" class="primary" onClick={next}>{answers.length + 1 === questions.length ? t.finish : t.next}</button>}
            heard={setCurrent}
          />
          {current && <Pronunciation attempts={current} />}
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(null)}>{inPlan ? strings.plan.skip : t.stop}</button>
          </div>
        </>
      ) : finish.kind === "working" ? (
        <p aria-busy="true">{s.analysing}</p>
      ) : finish.kind === "failed" ? (
        <>
          <Failure problem={finish.problem} signIn={signIn} retry={() => void send(answers)} text={finish.text} />
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(null)}>{inPlan ? strings.plan.continue : t.leave}</button>
          </div>
        </>
      ) : (
        <div class="result">
          {finish.body.session ? <p>{s.uses(finish.body.session.correct, finish.body.session.total)}</p> : <p class="notice">{s.tooFew(finish.analysis.items[code]?.opportunities ?? 0, MIN_USES)}</p>}
          <Standing body={finish.body} />
          <Found analysis={finish.analysis} code={code} />
          <SavingNote status={recordings.status} retry={recordings.retry} />
          <div class="actions">
            <button type="button" class="primary" onClick={() => onDone({ check: null })}>{inPlan ? strings.plan.continue : t.back}</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Every error Claude found in the answers, those of the trained form first. */
function Found({ analysis, code }: { analysis: GrammarRecord; code: string }) {
  const t = strings.grammar.practice;
  const s = strings.grammar.speaking;
  const found = grammarCatalogue.items
    .map((item) => ({ item, examples: analysis.items[item.code]?.examples ?? [] }))
    .filter(({ examples }) => examples.length > 0)
    .sort((a, b) => Number(b.item.code === code) - Number(a.item.code === code));
  return (
    <>
      {found.map(({ item, examples }) => (
        <div key={item.code}>
          <h3>{item.code === code ? item.title : s.also(item.title)}</h3>
          <ul class="mistakes" lang="en">
            {examples.map((x, i) => (
              <li key={i}>
                <Line right={false} text={x.sentence} label={t.wrongForm} />
                <Line right text={x.corrected} label={t.rightForm} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
