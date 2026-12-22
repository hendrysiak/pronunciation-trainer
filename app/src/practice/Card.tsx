import {
  cardText,
  targetScore,
  weakPhonemes,
  type Attempt,
  type AttemptSubmission,
  type CatalogueItem,
  type PracticeCard,
} from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import { Tip } from "../feedback/Tip";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import type { ModelVoice } from "./model-voice";
import { RecorderControls, useRecorder } from "./recorder";

/** The item's own sounds, or the whole recording where there is no item. */
export function scoreOf(attempt: Attempt, item: CatalogueItem | null): number | null {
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
  const [submission, setSubmission] = useState<AttemptSubmission | null>(null);
  const recorder = useRecorder(
    async (signal) => {
      setSubmission(null);
      return recordCard(scorer, card, signal);
    },
    (scored) => {
      keep(scored);
      setSubmission(scored);
    },
  );

  const cardScore = submission && scoreOf(submission.attempt, item);

  return (
    <div class="part">
      <h3>{title}</h3>
      <p class="muted small">{card.kind === "pair" ? p.pairHint : p.phraseHint}</p>
      <Model card={card} voice={voice} />
      <RecorderControls recorder={recorder} signIn={signIn}>
        {submission ? (
          <>
            <button type="button" class="primary" onClick={next}>{nextLabel}</button>
            <button type="button" onClick={() => void recorder.start()}>{p.repeat}</button>
          </>
        ) : (
          <button type="button" class="primary" onClick={() => void recorder.start()}>{p.record}</button>
        )}
      </RecorderControls>
      {submission && (
        <div class="result" aria-live="polite">
          <p class={cardScore === null ? "muted" : ""}>{cardScore === null ? p.noCardScore : item ? p.cardScore(cardScore) : p.wordScore(cardScore)}</p>
          <p class="muted" lang="en">{strings.heard(submission.attempt.recognizedText)}</p>
          <WordScores attempt={submission.attempt} />
          <Tip apiUrl={apiUrl} item={item} submission={submission} />
        </div>
      )}
    </div>
  );
}

/** Records and scores one card, read aloud. */
export async function recordCard(scorer: Scorer, card: PracticeCard, signal: AbortSignal): Promise<AttemptSubmission> {
  const { audioSeconds, attempt } = await scorer.score(cardText(card), signal);
  return { activity: "targeted-practice", audioSeconds, attempt };
}

/** What to say, with the model voice at normal and slow speed. */
export function Model({ card, voice }: { card: PracticeCard; voice: ModelVoice }) {
  const p = strings.practice;
  const words = card.kind === "pair" ? [card.a, card.b] : [{ word: card.text, ipa: card.ipa }];
  return (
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
  );
}

/** Each word's phonemes with their scores; weak ones highlighted. */
export function WordScores({ attempt }: { attempt: Attempt }) {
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
