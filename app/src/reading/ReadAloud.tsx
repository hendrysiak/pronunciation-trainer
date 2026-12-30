import { readingParts, spokenText, type AttemptSubmission, type Attempt } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import { SavingNote } from "../conversation/SavingNote";
import { useRecordings } from "../grammar/Speech";
import { WordScores } from "../practice/Card";
import type { ModelVoice } from "../practice/model-voice";
import { RecorderControls, useRecorder } from "../practice/recorder";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { WeakWords, type WordListActions } from "./PracticeWord";
import { weakWords } from "./sets";

/** What a book exercise needs. */
export interface BookExerciseProps {
  paragraph: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  list: WordListActions;
  /** The label of the button that ends it. */
  doneLabel: string;
  /** `did`: something was recorded. */
  onDone: (did: boolean) => void;
  /** Called with the first recording. */
  onSpoken: () => void;
}

/**
 * A paragraph read aloud, in parts short enough for one recording each. Azure
 * scores them against the text, and they count as Free Practice. Weak words are
 * offered for the Word List at the end.
 */
export function ReadAloud({ paragraph, signIn, scorer, voice, save, list, doneLabel, onDone, onSpoken }: BookExerciseProps) {
  const s = strings.reading;
  const parts = useMemo(() => readingParts(paragraph), [paragraph]);
  const [index, setIndex] = useState(0);
  /** The latest recording of each part. */
  const [attempts, setAttempts] = useState<Record<number, Attempt>>({});
  const spoken = useRef(false);
  const recordings = useRecordings(save, useMemo(() => crypto.randomUUID(), []));
  const part = parts[index];
  const recorder = useRecorder(
    (signal, turn) => {
      voice.stop();
      return scorer.score(spokenText(part!), signal, turn);
    },
    ({ attempt, audioSeconds }) => {
      recordings.keep([{ activity: "free-practice", audioSeconds, attempt } satisfies AttemptSubmission]);
      setAttempts({ ...attempts, [index]: attempt });
      if (!spoken.current) onSpoken();
      spoken.current = true;
    },
  );
  useEffect(() => () => voice.stop(), []);
  const recording = recorder.phase.kind === "recording";
  const attempt = attempts[index];
  const all = Object.values(attempts);

  if (part === undefined) {
    const words = all.reduce((n, a) => n + a.words.length, 0);
    const score = words > 0 ? Math.round(all.reduce((n, a) => n + a.scores.accuracy * a.words.length, 0) / words) : null;
    return (
      <div>
        {score === null ? <p>{s.nothingRead}</p> : <p class="round-score">{score}%</p>}
        {score !== null && <WeakWords words={weakWords(all).slice(0, 8)} list={list} />}
        <div class="actions">
          <button type="button" class="primary" onClick={() => onDone(all.length > 0)}>{doneLabel}</button>
          <button type="button" onClick={() => setIndex(0)}>{s.readAgain}</button>
        </div>
        <SavingNote status={recordings.status} retry={recordings.retry} />
      </div>
    );
  }
  const last = index + 1 === parts.length;
  return (
    <div>
      {parts.length > 1 && <p class="muted small">{s.part(index + 1, parts.length)}</p>}
      <p class="sentence" lang="en">{part}</p>
      <div class="actions">
        <button type="button" class="link hint-button" disabled={recording} onClick={() => void voice.play(spokenText(part), false)}>▶ {strings.practice.listen}</button>
      </div>
      <RecorderControls recorder={recorder} signIn={signIn} prompt={s.readNow}>
        {attempt ? (
          <>
            <button type="button" class="primary" onClick={() => setIndex(index + 1)}>{last ? s.finish : s.nextPart}</button>
            <button type="button" onClick={() => void recorder.start()}>{strings.practice.repeat}</button>
          </>
        ) : (
          <>
            <button type="button" class="primary" onClick={() => void recorder.start()}>{strings.practice.record}</button>
            <button type="button" onClick={() => setIndex(index + 1)}>{last ? s.finish : s.skipPart}</button>
          </>
        )}
      </RecorderControls>
      {attempt && !recording && (
        <div class="result" aria-live="polite">
          <p>{strings.practice.wordScore(Math.round(attempt.scores.accuracy))}</p>
          <details class="rule">
            <summary>{strings.wordsTitle}</summary>
            <WordScores attempt={attempt} />
          </details>
        </div>
      )}
      <SavingNote status={recordings.status} retry={recordings.retry} />
    </div>
  );
}
