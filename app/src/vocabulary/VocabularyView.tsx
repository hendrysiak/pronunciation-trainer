import { dayOf, vocabularyQueue, type VocabularyWord } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { addProblem } from "../reading/PracticeWord";
import { day, strings } from "../strings";
import { removeVocabularyWord } from "./api";
import type { VocabularyState } from "./use-vocabulary";

/** The Vocabulary List: what is due, and every word or sentence with its meaning and its next review. */
export function VocabularyView({ apiUrl, state, signIn, start }: { apiUrl: string; state: VocabularyState; signIn: string; start: () => void }) {
  const v = strings.vocabulary;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);

  async function remove(term: string) {
    setBusy(true);
    setProblem(null);
    const result = await removeVocabularyWord(apiUrl, term);
    setBusy(false);
    if (result.kind === "ok") state.set(result.body);
    else setProblem(result);
  }

  const { words } = state.vocabulary;
  // What is due first, then by the day it comes back.
  const due = vocabularyQueue(words, new Date());
  const later = words.filter((w) => !due.includes(w)).sort((a, b) => a.card!.due.localeCompare(b.card!.due));
  return (
    <section class="card words-card">
      <h2>{v.title}</h2>
      <p class="muted small">{v.intro}</p>
      {state.status === "loading" ? (
        <p aria-busy="true">{v.loading}</p>
      ) : state.status === "failed" ? (
        <>
          <p role="alert">{v.loadFailed}</p>
          <div class="actions">
            <a class="button" href={signIn}>{strings.signIn}</a>
            <button type="button" onClick={state.reload}>{strings.retry}</button>
          </div>
        </>
      ) : words.length === 0 ? (
        <p class="notice">{v.empty}</p>
      ) : (
        <>
          <p>{v.stats(state.stats.total, state.stats.due)}</p>
          <div class="actions">
            <button type="button" class="primary" disabled={state.stats.due === 0} onClick={start}>{v.review(state.stats.due)}</button>
          </div>
          {problem && <p class="small" role="alert">{addProblem(problem)}</p>}
          <ul class="word-list">
            {[...due, ...later].map((w) => (
              <li key={w.term}>
                <span>
                  {w.whole ? <span lang="en">{w.term} – </span> : <strong lang="en">{w.term} </strong>}<span lang="pl">{w.translation}</span>
                  <span class="muted small word-detail">{next(w)}</span>
                </span>
                <button type="button" class="link small" disabled={busy} aria-label={strings.words.removeLabel(w.term)} onClick={() => void remove(w.term)}>{strings.words.remove}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function next({ card }: VocabularyWord): string {
  const w = strings.words;
  return !card ? w.isNew : card.due <= dayOf(new Date()) ? w.dueNow : w.dueOn(day(card.due));
}
