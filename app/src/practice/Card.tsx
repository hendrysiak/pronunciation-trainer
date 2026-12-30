import {
  cardScore,
  cardText,
  missedWords,
  practiceSubmission,
  weakPhonemes,
  type Annotation,
  type Attempt,
  type AttemptSubmission,
  type CatalogueItem,
  type PracticeCard,
} from "@pronunciation-trainer/core";
import { useRef, useState } from "preact/hooks";
import { Tip } from "../feedback/Tip";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { playThrough, type ModelVoice } from "./model-voice";
import { RecorderControls, useRecorder, type Turn } from "./recorder";

/** Shadowing: say the line after the model, or together with it. */
type Shadow = "after" | "along";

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
  /** While shadowing: the model is playing, or it is the Learner's turn. */
  const [stage, setStage] = useState<Stage>("say");
  const how = useRef<Shadow>("after");
  const recorder = useRecorder(
    (signal, turn) => recordCard({ scorer, voice, card, item, signal, turn, along: how.current === "along", onStage: setStage }),
    (scored) => {
      keep(scored);
      setSubmission(scored);
    },
  );

  const record = (shadow: Shadow = how.current) => {
    how.current = shadow;
    void recorder.start();
  };
  const recording = recorder.phase.kind === "recording";
  const pairs = card.kind === "pair" ? [card] : [];
  const score = submission && cardScore(item, [submission.attempt], undefined, pairs);
  const missed = submission && missedText(card, item, submission.attempt);

  return (
    <div class="part">
      <h3>{title}</h3>
      <p class="muted small">{card.kind === "pair" ? p.pairHint : card.kind === "shadow" ? p.shadowHint : card.annotations ? p.sentenceHint : p.phraseHint}</p>
      <Model card={card} voice={voice} disabled={recording} />
      <RecorderControls recorder={recorder} signIn={signIn} prompt={stagePrompt(card, stage)}>
        {submission ? (
          <>
            <button type="button" class="primary" onClick={next}>{nextLabel}</button>
            <button type="button" onClick={() => record()}>{p.repeat}</button>
          </>
        ) : card.kind === "shadow" ? (
          <>
            <button type="button" class="primary" onClick={() => record("after")}>{p.shadowAfter}</button>
            <button type="button" onClick={() => record("along")}>{p.shadowAlong}</button>
          </>
        ) : (
          <button type="button" class="primary" onClick={() => record()}>{p.record}</button>
        )}
      </RecorderControls>
      {submission && !recording && (
        <div class="result" aria-live="polite">
          {(score !== null || !missed) && <p class={score === null ? "muted" : ""}>{scoreText(score, item)}</p>}
          {missed && <p>{missed}</p>}
          <p class="muted" lang="en">{strings.heard(submission.attempt.recognizedText)}</p>
          <WordScores attempt={submission.attempt} />
          <Tip apiUrl={apiUrl} item={item} submission={submission} />
        </div>
      )}
    </div>
  );
}

/** A card's score in words; only a sound item's score is about "this sound". */
export function scoreText(score: number | null, item: CatalogueItem | null): string {
  const p = strings.practice;
  if (score === null) return p.noCardScore;
  return item?.detector.kind === "phoneme" ? p.cardScore(score) : p.wordScore(score);
}

/** What went wrong with a pair whose words were not both said as themselves; null for any other recording. */
export function missedText(card: PracticeCard, item: CatalogueItem | null, attempt: Attempt): string | null {
  if (card.kind !== "pair" || !item) return null;
  const missed = missedWords(item, [card], attempt);
  const first = missed.find((m) => m.heardAs === null) ?? missed[0];
  if (!first) return null;
  return first.heardAs === null ? strings.practice.notHeard(first.word) : strings.practice.heardAs(first.word, first.heardAs);
}

/** listen: the model voice is playing. ready: the microphone is about to open. say, along: it is on. */
export type Stage = "listen" | "ready" | "say" | "along";

/** What the Learner should do at this moment of a recording. */
export function stagePrompt(card: PracticeCard, stage: Stage): string {
  if (card.kind !== "shadow") return strings.listening;
  return strings.practice.stages[stage] ?? strings.listening;
}

/**
 * Records and scores one card. A shadowing line is heard first, and the
 * microphone opens when it ends; `along` opens the microphone at once and plays
 * the model into the Learner's headphones meanwhile.
 */
export async function recordCard(input: {
  scorer: Scorer;
  voice: ModelVoice;
  card: PracticeCard;
  item: CatalogueItem | null;
  signal: AbortSignal;
  turn: Turn;
  along?: boolean;
  onStage: (stage: Stage) => void;
}): Promise<AttemptSubmission> {
  const { scorer, voice, card, item, signal, turn, along = false, onStage } = input;
  if (card.kind === "shadow") {
    onStage(along ? "ready" : "listen");
    if (along) {
      for (const end of [signal, turn.done]) end.addEventListener("abort", () => voice.stop(), { once: true });
    } else {
      await playThrough(voice, card.text, signal, longestLine(card.text));
      onStage("ready");
    }
  }
  const onListening = () => {
    turn.onListening();
    if (card.kind !== "shadow") return;
    onStage(along ? "along" : "say");
    if (along) void voice.play(card.text, false).catch(() => {});
  };
  const scored = await scorer.score(cardText(card), signal, { done: turn.done, onListening });
  return practiceSubmission(item, scored, card.kind === "pair" ? [] : card.annotations);
}

/** Time for the slowest narrator; a sentence from a book can be long. */
const longestLine = (text: string) => Math.max(10_000, text.split(/\s+/).length * 800);

/** What to say, with the model voice at normal and slow speed. */
export function Model({ card, voice, disabled }: { card: PracticeCard; voice: ModelVoice; /** While recording: the microphone would hear it. */ disabled: boolean }) {
  const p = strings.practice;
  const words = card.kind === "pair" ? [card.a, card.b] : [{ word: card.text, ipa: card.kind === "phrase" ? card.ipa : undefined }];
  const annotations = card.kind === "pair" ? [] : (card.annotations ?? []);
  return (
    <div class={card.kind === "pair" ? "pair" : ""}>
      {words.map((w) => (
        <div key={w.word} class="model">
          <p class="sentence" lang="en">{withStress(w.word, annotations)}</p>
          {w.ipa && <p class="ipa muted">/{w.ipa}/</p>}
          <div class="actions">
            <button type="button" disabled={disabled} aria-label={p.listenLabel(w.word)} onClick={() => void voice.play(w.word, false)}>▶ {p.listen}</button>
            <button type="button" disabled={disabled} aria-label={p.slowLabel(w.word)} onClick={() => void voice.play(w.word, true)}>🐢 {p.slow}</button>
          </div>
        </div>
      ))}
      {annotations[0] && <p class="muted small">{p.melody[annotations[0].type]}</p>}
    </div>
  );
}

/** The text with the stressed words in bold; other annotations are about the whole sentence. */
function withStress(text: string, annotations: readonly Annotation[]) {
  const stress = annotations.find((a) => a.type === "nuclear-stress" || a.type === "contrastive-stress");
  const at = stress ? text.toLowerCase().search(new RegExp(`\\b${stress.at.toLowerCase()}\\b`)) : -1;
  if (!stress || at < 0) return text;
  const end = at + stress.at.length;
  return <>{text.slice(0, at)}<strong>{text.slice(at, end)}</strong>{text.slice(end)}</>;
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
