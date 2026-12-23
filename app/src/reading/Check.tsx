import {
  CHECK_ANSWER_SECONDS,
  MAX_CHECK_ANSWER,
  type AnswerResult,
  type CheckAnswers,
  type LearnerReading,
  type ReadingAnswer,
  type ReadingQuestion,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import { Failure } from "../grammar/Exercise";
import { Speak, transcript, useRecordings, type Speech } from "../grammar/Speech";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { askQuestions, submitCheck } from "./api";

type Stage =
  | { kind: "asking" }
  | { kind: "no-questions"; problem: ApiProblem }
  | { kind: "answering"; questions: ReadingQuestion[] }
  | { kind: "marking"; check: CheckAnswers }
  | { kind: "not-marked"; check: CheckAnswers; problem: ApiProblem }
  | { kind: "marked"; check: CheckAnswers; results: AnswerResult[] };

type Way = "choice" | "write" | "say";
const WAYS: readonly Way[] = ["choice", "write", "say"];

/**
 * A Comprehension Check: three questions about what was just read, each
 * answered by choice, in writing or aloud. It can be left at any moment.
 */
export function Check(props: {
  /** What was read. */
  text: string;
  book: string;
  chapter: number;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  onReading: (reading: LearnerReading | null) => void;
  onDone: () => void;
}) {
  const { text, book, chapter, apiUrl, signIn, scorer, voice, save, onReading, onDone } = props;
  const s = strings.reading.check;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [stage, setStage] = useState<Stage>({ kind: "asking" });
  const [answers, setAnswers] = useState<ReadingAnswer[]>([]);
  const [way, setWay] = useState<Way>("choice");
  const [draft, setDraft] = useState<{ text: string; spoken: boolean }>({ text: "", spoken: false });
  const recordings = useRecordings(save, id);
  const speech: Speech = { scorer, voice, activity: "free-practice", keep: recordings.keep };

  async function ask() {
    setStage({ kind: "asking" });
    const result = await askQuestions(apiUrl, text);
    setStage(result.kind === "ok" ? { kind: "answering", questions: result.body.questions } : { kind: "no-questions", problem: result });
  }
  useEffect(() => void ask(), []);

  async function send(check: CheckAnswers) {
    setStage({ kind: "marking", check });
    const result = await submitCheck(apiUrl, check);
    if (result.kind !== "ok") return setStage({ kind: "not-marked", check, problem: result });
    onReading(result.body.reading);
    setStage({ kind: "marked", check, results: result.body.results });
  }

  function answered(questions: ReadingQuestion[], answer: ReadingAnswer) {
    const next = [...answers, answer];
    setAnswers(next);
    setDraft({ text: "", spoken: false });
    if (next.length === questions.length) void send({ id, book, chapter, answers: questions.map((question, i) => ({ question, answer: next[i]! })) });
  }

  switch (stage.kind) {
    case "asking":
      return <p aria-busy="true">{s.asking}</p>;
    case "no-questions":
      return <Failure problem={stage.problem} signIn={signIn} retry={() => void ask()} text={s.noQuestions} />;
    case "marking":
      return <p aria-busy="true">{s.marking}</p>;
    case "not-marked":
      return <Failure problem={stage.problem} signIn={signIn} retry={() => void send(stage.check)} text={s.notMarked} />;
    case "answering": {
      const { questions } = stage;
      const question = questions[answers.length];
      if (!question) return null;
      return (
        <div key={answers.length}>
          <p class="muted small">{s.questionOf(answers.length + 1, questions.length)}</p>
          <p class="sentence" lang="en">{question.question}</p>
          <div class="scale" role="group" aria-label={s.how}>
            {WAYS.map((w) => (
              <button key={w} type="button" aria-pressed={way === w} onClick={() => setWay(w)}>{s.ways[w]}</button>
            ))}
          </div>
          {way === "choice" ? (
            <div class="options" lang="en">
              {question.options.map((option, i) => (
                <button key={i} type="button" onClick={() => answered(questions, { kind: "choice", option: i })}>{option}</button>
              ))}
            </div>
          ) : (
            <form
              class="written"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.text.trim()) answered(questions, { kind: "text", text: draft.text.trim(), spoken: draft.spoken });
              }}
            >
              {way === "say" && (
                <Speak
                  speech={speech}
                  signIn={signIn}
                  seconds={CHECK_ANSWER_SECONDS}
                  label={draft.text ? s.sayAgain : s.say}
                  heard={(attempts) => setDraft({ text: transcript(attempts).slice(0, MAX_CHECK_ANSWER), spoken: true })}
                />
              )}
              {(way === "write" || draft.text !== "") && (
                <>
                  <textarea
                    rows={3}
                    lang="en"
                    aria-label={s.yourAnswer}
                    placeholder={s.placeholder}
                    maxLength={MAX_CHECK_ANSWER}
                    value={draft.text}
                    onInput={(e) => setDraft({ text: e.currentTarget.value, spoken: draft.spoken && way === "say" })}
                  />
                  <button type="submit" class="primary" disabled={draft.text.trim() === ""}>{s.answer}</button>
                </>
              )}
            </form>
          )}
        </div>
      );
    }
    case "marked": {
      const { check, results } = stage;
      return (
        <div role="status">
          <p class="round-score">{s.score(results.filter((r) => r.correct).length, results.length)}</p>
          <ol class="check-results">
            {check.answers.map(({ question, answer }, i) => {
              const { correct, feedback } = results[i]!;
              return (
                <li key={i} class={correct ? "good" : "weak"}>
                  <p lang="en"><strong>{question.question}</strong></p>
                  <p>
                    <span class="mark" aria-hidden="true">{correct ? "✓" : "✗"}</span>{" "}
                    <span class="hidden">{correct ? s.right : s.wrong}</span>
                    <span lang="en">{answer.kind === "choice" ? question.options[answer.option] : answer.text}</span>
                  </p>
                  {feedback && <p class="small" lang="pl">{feedback}</p>}
                  {!correct && <p class="small">{s.rightAnswer} <span lang="en">{question.options[question.right]}</span></p>}
                </li>
              );
            })}
          </ol>
          <div class="actions">
            <button type="button" class="primary" onClick={onDone}>{s.done}</button>
          </div>
        </div>
      );
    }
  }
}
