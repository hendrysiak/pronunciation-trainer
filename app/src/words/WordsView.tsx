import { dayOf, MASTERED_WORD_DAYS, WORD_TAGS, wordQueue, type LearnerWords, type ListedWord, type WordTag } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { day, strings } from "../strings";
import { addWord, removeWord } from "./api";
import type { WordListState } from "./use-words";

/** The Word List: what is due, a form for own words, and every word with its next review. */
export function WordsView({ apiUrl, state, signIn, reload, review }: { apiUrl: string; state: WordListState; signIn: string; reload: () => void; /** Starts a round of due words; null while it cannot. */ review: (() => void) | null }) {
  const w = strings.words;
  const { status, words, stats, set } = state;
  const [text, setText] = useState("");
  const [tag, setTag] = useState<WordTag>("it");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  async function change(request: Promise<ApiResult<LearnerWords>>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    setAdded(null);
    const result = await request;
    setBusy(false);
    if (result.kind === "ok") set(result.body);
    else setProblem(result);
    return result.kind === "ok";
  }

  async function add(e: Event) {
    e.preventDefault();
    const word = text.trim();
    if (!word || !(await change(addWord(apiUrl, { word, tag })))) return;
    setAdded(word);
    setText("");
  }

  if (status !== "loaded") {
    return (
      <section class="card">
        <h2>{w.title}</h2>
        {status === "loading" ? <p aria-busy="true">{w.loading}</p> : <p role="alert">{w.loadFailed}</p>}
        {status === "failed" && (
          <div class="actions">
            <a class="button" href={signIn}>{strings.signIn}</a>
            <button type="button" onClick={reload}>{strings.retry}</button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section class="card words-card">
      <h2>{w.title}</h2>
      <p class="muted small">{w.intro}</p>
      <p>{w.stats(stats)}</p>
      <div class="actions">
        <button type="button" class="primary" disabled={!review || stats.due === 0} onClick={() => review?.()}>{w.review(stats.due)}</button>
      </div>
      <form class="add-word" onSubmit={(e) => void add(e)}>
        <h3>{w.addTitle}</h3>
        <label class="field">
          {w.word}
          <input type="text" lang="en" autocapitalize="off" autocomplete="off" maxLength={40} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        </label>
        <div class="scale" role="group" aria-label={w.tag}>
          {WORD_TAGS.map((t) => (
            <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(t)}>{w.tags[t]}</button>
          ))}
        </div>
        <div class="actions">
          <button type="submit" disabled={busy || text.trim() === ""}>{w.add}</button>
        </div>
      </form>
      {added && <p class="small" role="status">{w.added(added)}</p>}
      {problem && <p class="small" role="alert">{problemText(problem)}</p>}
      <ul class="word-list">
        {wordQueue(words, new Date(), () => 0).map((word) => (
          <li key={word.word}>
            <span>
              <strong lang="en">{word.word}</strong> {word.ipa && <span class="ipa muted small">/{word.ipa}/</span>}
              <span class="muted small word-detail">{w.tags[word.tag]} · {next(word)}</span>
            </span>
            <button type="button" class="link small" disabled={busy} aria-label={w.removeLabel(word.word)} onClick={() => void change(removeWord(apiUrl, word.word))}>{w.remove}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function next({ card }: ListedWord): string {
  const w = strings.words;
  if (!card) return w.isNew;
  const when = card.due <= dayOf(new Date()) ? w.dueNow : w.dueOn(day(card.due));
  return card.interval > MASTERED_WORD_DAYS ? `${w.mastered} · ${when}` : when;
}

function problemText(problem: ApiProblem): string {
  const f = strings.words.failure;
  if (problem.kind !== "error") return f[problem.kind];
  if (problem.error === "invalid_word" || problem.error === "list_full" || problem.error === "daily_limit") return f[problem.error];
  return f.server(problem.status);
}
