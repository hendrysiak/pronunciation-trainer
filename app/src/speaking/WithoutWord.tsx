import { EXPLAIN_SECONDS, leastRecent, MAX_EXPLANATION, type GuessResponse } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { SavingNote } from "../conversation/SavingNote";
import { Failure } from "../grammar/Exercise";
import { Speak, transcript, useRecordings, type Speech } from "../grammar/Speech";
import { strings } from "../strings";
import { guessWord } from "./api";
import { cards } from "./content";
import type { SpeakingExerciseProps } from "./exercise";

type Stage =
  | { kind: "asking" }
  | { kind: "guessing"; said: string }
  | { kind: "failed"; said: string; problem: ApiProblem }
  | { kind: "guessed"; said: string; body: GuessResponse };

/** A word to explain in 45 seconds without saying it or three words close to it; Claude guesses from what was heard. */
export function WithoutWord({ state, apiUrl, signIn, scorer, voice, save, inPlan = false, onDone }: SpeakingExerciseProps) {
  const t = strings.speaking.withoutWord;
  const id = useMemo(() => crypto.randomUUID(), []);
  // Fixed at the start: finishing one must not reorder the rest.
  const [queue] = useState(() => leastRecent(cards, state.speaking.cards));
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>({ kind: "asking" });
  const [did, setDid] = useState(false);
  const recordings = useRecordings(save, id);
  // The Learner's own words are natural speech, so their sounds feed the Error Profile, like a conversation's.
  const speech: Speech = { scorer, voice, activity: "free-practice", keep: recordings.keep };
  const card = queue[index % queue.length]!;

  const top = useRef<HTMLElement>(null);
  useEffect(() => top.current?.scrollIntoView(), [index]);
  useEffect(() => () => voice.stop(), []);

  async function guess(said: string) {
    setStage({ kind: "guessing", said });
    const result = await guessWord(apiUrl, { card: card.id, transcript: said });
    if (result.kind !== "ok") return setStage({ kind: "failed", said, problem: result });
    state.set(result.body.speaking);
    setDid(true);
    setStage({ kind: "guessed", said, body: result.body });
  }

  function another() {
    voice.stop();
    setIndex(index + 1);
    setStage({ kind: "asking" });
  }

  return (
    <section class="card check-card" ref={top}>
      <h2>{t.title}</h2>
      <p class="muted small">{t.ask(EXPLAIN_SECONDS)}</p>
      <div class="guess-card" lang="en">
        <p class="guess-word">{card.word}</p>
        <p class="muted small" lang="en">{t.banned}</p>
        <ul>
          {card.banned.map((word) => <li key={word}>{word}</li>)}
        </ul>
      </div>
      {stage.kind === "asking" ? (
        <>
          <Speak
            key={index}
            speech={speech}
            signIn={signIn}
            seconds={EXPLAIN_SECONDS}
            countdown
            label={t.start}
            heard={(attempts) => {
              const said = transcript(attempts).slice(0, MAX_EXPLANATION);
              if (said) void guess(said);
            }}
          />
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(did)}>{inPlan && !did ? strings.plan.skip : strings.speaking.leave}</button>
            <button type="button" class="link" onClick={another}>{t.another}</button>
          </div>
        </>
      ) : (
        <>
          <p>{strings.grammar.speaking.heard} <span lang="en">{stage.said}</span></p>
          {stage.kind === "guessing" && <p aria-busy="true">{t.working}</p>}
          {stage.kind === "failed" && (
            <>
              <Failure problem={stage.problem} signIn={signIn} retry={() => void guess(stage.said)} text={t.failed} />
              <div class="actions">
                <button type="button" class="link" onClick={() => onDone(did)}>{inPlan ? strings.plan.continue : strings.speaking.leave}</button>
              </div>
            </>
          )}
          {stage.kind === "guessed" && (
            <>
              <div role="status">
                <p class={`verdict ${stage.body.guessed ? "good" : "weak"}`}>{stage.body.guessed ? t.guessed : t.notGuessed(stage.body.guess)}</p>
                {stage.body.banned.length > 0 && <p>{t.saidBanned(stage.body.banned)}</p>}
              </div>
              <h3>{t.example}</h3>
              <p lang="en">{card.example}</p>
              <button type="button" class="link hint-button" aria-label={strings.practice.listenLabel(card.example)} onClick={() => void voice.play(card.example, false)}>▶ {strings.practice.listen}</button>
              <div class="actions">
                <button type="button" class={inPlan ? "" : "primary"} onClick={another}>{t.another}</button>
                <button type="button" class={inPlan ? "primary" : ""} onClick={() => onDone(true)}>{inPlan ? strings.plan.continue : strings.speaking.back}</button>
              </div>
            </>
          )}
        </>
      )}
      <SavingNote status={recordings.status} retry={recordings.retry} />
    </section>
  );
}
