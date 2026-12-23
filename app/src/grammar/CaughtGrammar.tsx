import { caughtMistakes, type AttemptSubmission, type GrammarRecord, type GrammarTextRequest } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import type { Outcome } from "../text-queue";
import { judgeAnswer } from "./api";
import { Exercise } from "./Exercise";
import { grammarCatalogue } from "./GrammarView";
import type { GrammarQueue } from "./queue";

/** Null before a text was sent. */
export type GrammarAnalysis = Outcome<GrammarRecord> | "working" | null;

/** Sends a finished conversation to the grammar analysis and follows how it goes. It arrives also when the Learner leaves. */
export function useGrammarAnalysis(add: GrammarQueue["add"]): { analysis: GrammarAnalysis; analyse: (text: GrammarTextRequest) => void } {
  const [analysis, setAnalysis] = useState<GrammarAnalysis>(null);
  const unwatch = useRef<() => void>(() => {});
  useEffect(() => () => unwatch.current(), []);
  return {
    analysis,
    analyse(text) {
      setAnalysis("working");
      unwatch.current = add(text, setAnalysis);
    },
  };
}

/**
 * After a conversation: the grammar errors Claude caught in it, and a short
 * exercise to say those sentences again, corrected. It is practice only: the
 * errors themselves are in the Grammar Profile already.
 */
export function CaughtGrammar(props: {
  analysis: GrammarAnalysis;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  keep: (submission: AttemptSubmission) => void;
}) {
  const { analysis, apiUrl, signIn, scorer, voice, keep } = props;
  const t = strings.grammar.caught;
  const mistakes = useMemo(() => (analysis !== null && analysis !== "working" && analysis.kind === "ok" ? caughtMistakes(grammarCatalogue, analysis.body.items) : []), [analysis]);
  /** How many are done; null before the exercise has started. */
  const [done, setDone] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  if (analysis === null) return null;
  const mistake = done === null ? undefined : mistakes[done];
  const label = strings.grammar.practice;
  return (
    <section class="talk-feedback">
      <h3>{t.title}</h3>
      {analysis === "working" ? (
        <p class="muted" role="status" aria-busy="true">{t.working}</p>
      ) : analysis.kind === "failed" ? (
        <p role="status">{analysis.kept ? t.later : t.failed}</p>
      ) : mistakes.length === 0 ? (
        <p role="status">{t.none}</p>
      ) : done === null ? (
        <>
          <p role="status">{t.found(mistakes.length)}</p>
          <ul class="mistakes">
            {mistakes.map(({ title, exercise }) => (
              <li key={exercise.prompt}>
                <p lang="en">{exercise.prompt}</p>
                <p class="muted small">{title}</p>
              </li>
            ))}
          </ul>
          <div class="actions">
            <button type="button" onClick={() => setDone(0)}>{t.start}</button>
          </div>
        </>
      ) : mistake ? (
        <div class="notice practice">
          <p class="muted small">{t.sentence(done + 1, mistakes.length)} · {mistake.title}</p>
          <Exercise
            key={done}
            exercise={mistake.exercise}
            judge={(answer) => judgeAnswer(apiUrl, mistake.code, mistake.exercise, answer, true)}
            speech={{ scorer, voice, activity: "targeted-practice", keep: (attempts) => attempts.forEach(keep) }}
            signIn={signIn}
            nextLabel={done + 1 === mistakes.length ? label.finish : label.next}
            next={(_, correct) => {
              if (correct) setRight(right + 1);
              setDone(done + 1);
            }}
          />
          <div class="actions">
            <button type="button" class="link" onClick={() => setDone(null)}>{t.stop}</button>
          </div>
        </div>
      ) : (
        <p class="notice good" role="status">{t.done(right, mistakes.length)}</p>
      )}
    </section>
  );
}
