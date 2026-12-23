import { dayOf, PHRASE_ROUND, phraseQueue, type ListedPhrase, type PhraseSet, type PhraseSetItem } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { Failure } from "../grammar/Exercise";
import type { ModelVoice } from "../practice/model-voice";
import { day, strings } from "../strings";
import { takeSet } from "./api";
import { PhraseInfo } from "./PhraseInfo";
import type { PhrasesState } from "./use-phrases";

/** What a round is made of: a set just taken, which is shown first, or items that are due. */
export interface PhraseTask {
  learn: PhraseSet | null;
  items: PhraseSetItem[];
}

export const dueTask = (listed: readonly ListedPhrase[], count = PHRASE_ROUND): PhraseTask => ({
  learn: null,
  items: phraseQueue(listed, new Date()).slice(0, count).map((p) => p.item),
});

/** The Phrase Sets: what is due, a new set when there is room for it, all the others to choose from, and those taken. */
export function PhrasesView(props: { apiUrl: string; signIn: string; state: PhrasesState; voice: ModelVoice; /** Starts a round; null while it cannot. */ start: ((task: PhraseTask) => void) | null }) {
  const { apiUrl, signIn, state, voice, start } = props;
  const p = strings.phrases;
  const { status, listed, stats } = state;
  const [taking, setTaking] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ set: PhraseSet; problem: ApiProblem } | null>(null);

  async function take(set: PhraseSet) {
    setTaking(set.code);
    setFailed(null);
    const result = await takeSet(apiUrl, set.code);
    setTaking(null);
    if (result.kind !== "ok") return setFailed({ set, problem: result });
    state.set(result.body);
    start?.({ learn: set, items: set.items });
  }

  if (status !== "loaded") {
    return (
      <section class="card">
        <h2>{p.title}</h2>
        {status === "loading" ? <p aria-busy="true">{p.loading}</p> : <p role="alert">{p.loadFailed}</p>}
        {status === "failed" && (
          <div class="actions">
            <a class="button" href={signIn}>{strings.signIn}</a>
            <button type="button" onClick={state.reload}>{strings.retry}</button>
          </div>
        )}
      </section>
    );
  }

  const { suggested, left } = stats;
  const others = left.filter((s) => s !== suggested);
  const taken = [...new Set(listed.map((l) => l.set))].reverse();
  const takeButton = (set: PhraseSet, primary: boolean) => (
    <button type="button" class={primary ? "primary" : ""} disabled={!start || taking !== null} aria-label={p.takeLabel(set.topic)} onClick={() => void take(set)}>
      {taking === set.code ? p.taking : p.take}
    </button>
  );
  return (
    <>
      <section class="card phrases-card">
        <h2>{p.title}</h2>
        <p class="muted small">{p.intro}</p>
        {listed.length > 0 && (
          <>
            <p>{p.stats(stats.total, stats.due)}</p>
            <div class="actions">
              <button type="button" class="primary" disabled={!start || stats.due === 0} onClick={() => start?.(dueTask(listed))}>{p.review(Math.min(stats.due, PHRASE_ROUND))}</button>
            </div>
          </>
        )}
        {suggested ? (
          <div class="next-set">
            <h3>{p.next(suggested.topic)}</h3>
            <p class="muted small">{p.kinds[suggested.kind]}</p>
            <div class="actions">{takeButton(suggested, stats.due === 0)}</div>
          </div>
        ) : (
          left.length > 0 && <p class="muted small">{p.canWait}</p>
        )}
        {left.length === 0 && <p>{p.allTaken}</p>}
        {failed && <Failure problem={failed.problem} signIn={signIn} retry={() => void take(failed.set)} text={p.takeFailed} />}
        {others.length > 0 && (
          <details class="rule">
            <summary>{p.others(others.length)}</summary>
            <ul class="word-list">
              {others.map((set) => (
                <li key={set.code}>
                  <span>
                    <strong>{set.topic}</strong>
                    <span class="muted small word-detail">{p.kinds[set.kind]}</span>
                  </span>
                  {takeButton(set, false)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {taken.length > 0 && (
        <section class="card phrases-card">
          <h2>{p.yours}</h2>
          {taken.map((set) => (
            <details key={set.code} class="rule">
              <summary>{set.topic}</summary>
              {listed.filter((l) => l.set === set).map(({ item, card }) => (
                <details key={item.code} class="rule phrase">
                  <summary>
                    <span>
                      <span lang="en">{item.phrase}</span>
                      <span class="muted small word-detail">{card === null ? p.isNew : card.due <= dayOf(new Date()) ? p.dueNow : p.dueOn(day(card.due))}</span>
                    </span>
                  </summary>
                  <PhraseInfo item={item} voice={voice} />
                </details>
              ))}
            </details>
          ))}
        </section>
      )}
    </>
  );
}
