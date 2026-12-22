import {
  cardText,
  targetScore,
  weakPhonemes,
  type Attempt,
  type AttemptSubmission,
  type CatalogueItem,
  type PracticeCard,
} from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { Tip } from "../feedback/Tip";
import { Failure } from "../ScoreTest";
import { micPermission, openMicrophone, stopStream } from "../scoring/microphone";
import { ScoreError, type ScoreFailure, type Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import type { ModelVoice } from "./model-voice";

type CardPhase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  | { kind: "recording"; controller: AbortController }
  | { kind: "scored"; submission: AttemptSubmission }
  | { kind: "failed"; failure: ScoreFailure };

/** The item's own sounds, or the whole recording where there is no item. */
function scoreOf(attempt: Attempt, item: CatalogueItem | null): number | null {
  return item ? targetScore(item, [attempt]) : Math.round(attempt.scores.accuracy);
}

/** One card: hear the model (normal or slow), record, see the scores and Claude's tip, then Repeat or Next. */
export function Card(props: {
  card: PracticeCard;
  title: string;
  /** The label of the button that goes on. */
  nextLabel: string;
  /** The catalogue item the card trains; null for a word that belongs to none. */
  item: CatalogueItem | null;
  apiUrl: string;
  scorer: Scorer;
  voice: ModelVoice;
  signIn: string;
  /** Called with every scored recording. */
  keep: (submission: AttemptSubmission) => void;
  next: () => void;
}) {
  const { card, title, nextLabel, item, apiUrl, scorer, voice, signIn, keep, next } = props;
  const p = strings.practice;
  const [phase, setPhase] = useState<CardPhase>({ kind: "idle" });
  const live = useRef(true);
  const running = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      live.current = false;
      running.current?.abort();
    },
    [],
  );

  async function record(micAllowed?: boolean) {
    if (!(micAllowed ?? (await micPermission()) === "granted")) return setPhase({ kind: "explain-mic" });
    const controller = new AbortController();
    running.current = controller;
    setPhase({ kind: "recording", controller });
    try {
      const scored = await scorer.score(cardText(card), controller.signal);
      if (!live.current) return;
      const submission: AttemptSubmission = { activity: "targeted-practice", audioSeconds: scored.audioSeconds, attempt: scored.attempt };
      keep(submission);
      setPhase({ kind: "scored", submission });
    } catch (error) {
      if (!live.current) return;
      if (error instanceof DOMException && error.name === "AbortError") return setPhase({ kind: "idle" });
      setPhase({ kind: "failed", failure: error instanceof ScoreError ? error.failure : { kind: "unreadable", details: String(error) } });
    }
  }

  async function allowMic() {
    const result = await openMicrophone();
    if (!result.ok) return setPhase({ kind: "failed", failure: { kind: result.reason } });
    stopStream(result.stream);
    await record(true);
  }

  const words = card.kind === "pair" ? [card.a, card.b] : [{ word: card.text, ipa: card.ipa }];
  const cardScore = phase.kind === "scored" ? scoreOf(phase.submission.attempt, item) : null;

  return (
    <div class="part">
      <h3>{title}</h3>
      <p class="muted small">{card.kind === "pair" ? p.pairHint : p.phraseHint}</p>
      <div class={card.kind === "pair" ? "pair" : ""}>
        {words.map((w) => (
          <div key={w.word} class="model">
            <p class="sentence" lang="en">{w.word}</p>
            {w.ipa && <p class="ipa muted">/{w.ipa}/</p>}
            <div class="actions">
              <button type="button" aria-label={p.listenLabel(w.word)} onClick={() => void voice.play(w.word, false)}>▶ {p.listen}</button>
              <button type="button" aria-label={p.slowLabel(w.word)} onClick={() => void voice.play(w.word, true)}>🐢 {p.slow}</button>
            </div>
          </div>
        ))}
      </div>

      {phase.kind === "explain-mic" ? (
        <div class="notice">
          <h3>{strings.micTitle}</h3>
          <p>{strings.micBody}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => void allowMic()}>{strings.micAllow}</button>
            <button type="button" onClick={() => setPhase({ kind: "idle" })}>{strings.cancel}</button>
          </div>
        </div>
      ) : phase.kind === "recording" ? (
        <div class="notice" aria-live="polite">
          <p class="listening">{strings.listening}</p>
          <div class="actions">
            <button type="button" onClick={() => phase.controller.abort()}>{strings.cancel}</button>
          </div>
        </div>
      ) : (
        <div class="actions">
          {phase.kind === "scored" ? (
            <>
              <button type="button" class="primary" onClick={next}>{nextLabel}</button>
              <button type="button" onClick={() => void record()}>{p.repeat}</button>
            </>
          ) : (
            <button type="button" class="primary" onClick={() => void record()}>{p.record}</button>
          )}
        </div>
      )}

      {phase.kind === "failed" && <Failure failure={phase.failure} signIn={signIn} />}
      {phase.kind === "scored" && (
        <div class="result" aria-live="polite">
          <p class={cardScore === null ? "muted" : ""}>{cardScore === null ? p.noCardScore : item ? p.cardScore(cardScore) : p.wordScore(cardScore)}</p>
          <p class="muted" lang="en">{strings.heard(phase.submission.attempt.recognizedText)}</p>
          <WordScores attempt={phase.submission.attempt} />
          <Tip apiUrl={apiUrl} item={item} submission={phase.submission} />
        </div>
      )}
    </div>
  );
}

/** Each word's phonemes with their scores; weak ones highlighted. */
function WordScores({ attempt }: { attempt: Attempt }) {
  const weak = new Set(weakPhonemes(attempt).map((w) => w.phoneme));
  return (
    <ul class="word-scores">
      {attempt.words.map((w, i) => (
        <li key={i}>
          <span lang="en">{w.word}</span> <span class="muted small">{Math.round(w.accuracy)}</span>{" "}
          <span class="ipa">
            {w.phonemes.map((ph, j) => (
              <span key={j} class={weak.has(ph) ? "weak" : ""} title={String(Math.round(ph.accuracy))}>
                {ph.phoneme}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
