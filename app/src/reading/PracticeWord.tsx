import { wordKey, type LearnerWords, type ListedWord } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { strings } from "../strings";
import { addWord } from "../words/api";

export interface WordListActions {
  apiUrl: string;
  words: readonly ListedWord[];
  setWords: (words: LearnerWords) => void;
}

/** Puts a word on the Word List, only when it is pressed; says so when it is there already. */
export function PracticeWord({ word, list, label, primary = false }: { word: string; list: WordListActions; label: string; primary?: boolean }) {
  const s = strings.reading;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const spelled = word.replaceAll("’", "'");
  if (list.words.some((w) => wordKey(w.word) === wordKey(spelled))) return <p class="small done-note" role="status">✓ {s.onWordList(word)}</p>;

  async function add() {
    setBusy(true);
    setProblem(null);
    const result = await addWord(list.apiUrl, { word: spelled, tag: "everyday" });
    setBusy(false);
    if (result.kind === "ok") list.setWords(result.body);
    else setProblem(result);
  }
  return (
    <>
      <button type="button" class={primary ? "primary" : ""} disabled={busy} onClick={() => void add()}>{label}</button>
      {problem && <p class="small" role="alert">{addProblem(problem)}</p>}
    </>
  );
}

export function addProblem(problem: ApiProblem): string {
  const f = strings.words.failure;
  if (problem.kind !== "error") return f[problem.kind];
  if (problem.error === "invalid_word" || problem.error === "list_full" || problem.error === "daily_limit") return f[problem.error];
  return f.server(problem.status);
}

/** The weak words of what was read aloud, each with a button for the Word List. */
export function WeakWords({ words, list }: { words: readonly string[]; list: WordListActions }) {
  const s = strings.reading;
  if (words.length === 0) return <p class="muted small">{s.noWeakWords}</p>;
  return (
    <>
      <h3>{s.weakWords}</h3>
      <ul class="weak-words">
        {words.map((w) => (
          <li key={w}>
            <strong lang="en">{w}</strong>
            <PracticeWord word={w} list={list} label={s.practisePronunciation} />
          </li>
        ))}
      </ul>
    </>
  );
}
