import { checkQuestions, GAP, loadGrammarCheck, type CheckAnswer } from "@pronunciation-trainer/core";
import { useMemo, useState } from "preact/hooks";
import checkJson from "../../../content/grammar-check.v1.json";
import type { ApiProblem } from "../api";
import { strings } from "../strings";
import { submitCheck } from "./api";
import { grammarCatalogue } from "./GrammarView";

const check = loadGrammarCheck(checkJson, grammarCatalogue);

/**
 * The Grammar Check: closed questions one at a time, without telling right from
 * wrong, so it measures and does not teach. An item that goes wrong gets more
 * questions. The answers are sent once, at the end; the server scores them.
 */
export function GrammarCheck({ apiUrl, signIn, onDone }: { apiUrl: string; signIn: string; onDone: () => void }) {
  const t = strings.grammar.check;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [answers, setAnswers] = useState<CheckAnswer[]>([]);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const left = checkQuestions(check, grammarCatalogue, answers);
  const question = left[0];

  async function send(all: CheckAnswer[]) {
    setProblem(null);
    const result = await submitCheck(apiUrl, id, all);
    if (result.kind === "ok") onDone();
    else setProblem(result);
  }

  function answer(text: string) {
    const all = [...answers, { question: question!.id, answer: text }];
    setAnswers(all);
    setTyped("");
    if (checkQuestions(check, grammarCatalogue, all).length === 0) void send(all);
  }

  if (!question) {
    const f = t.failure;
    return (
      <section class="card">
        <h2>{t.title}</h2>
        {!problem ? (
          <p aria-busy="true">{t.saving}</p>
        ) : (
          <div class="problem notice" role="alert">
            <p>{problem.kind !== "error" ? f[problem.kind] : problem.error === "daily_limit" ? f.daily_limit : f.server(problem.status)}</p>
            <div class="actions">
              {problem.kind === "signed-out" && <a class="button" href={signIn} target="_blank" rel="noopener">{strings.signIn}</a>}
              <button type="button" onClick={() => void send(answers)}>{strings.retry}</button>
              <button type="button" onClick={onDone}>{t.leave}</button>
            </div>
          </div>
        )}
      </section>
    );
  }

  const [before, after] = question.prompt.split(GAP);
  return (
    <section class="card check-card">
      <h2>{t.title}</h2>
      <progress max={answers.length + left.length} value={answers.length} aria-label={t.progressLabel} />
      <p class="muted small">{question.instruction}</p>
      <p class="sentence" lang="en" aria-live="polite">{before}<span class="gap" role="img" aria-label={t.gap} />{after}</p>
      {question.options ? (
        <div class="options" lang="en">
          {/* Keyed by question, so the last tapped button does not stay focused on the next one. */}
          {question.options.map((o) => (
            <button key={`${question.id} ${o}`} type="button" onClick={() => answer(o)}>{o === "—" ? t.noWord : o}</button>
          ))}
        </div>
      ) : (
        <form
          class="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim() !== "") answer(typed);
          }}
        >
          <input
            key={question.id}
            ref={(el) => el?.focus()}
            type="text"
            lang="en"
            aria-label={t.answerLabel}
            maxLength={60}
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck={false}
            value={typed}
            onInput={(e) => setTyped(e.currentTarget.value)}
          />
          <button type="submit" class="primary" disabled={typed.trim() === ""}>{t.next}</button>
        </form>
      )}
      <div class="actions">
        <button type="button" class="link" onClick={() => answer("")}>{t.notSure}</button>
        <button type="button" class="link" onClick={onDone}>{t.stop}</button>
      </div>
    </section>
  );
}
