import { freeSpeechSubmissions, MAX_GRAMMAR_ANSWER, type Activity, type AttemptSubmission, type SpokenWord } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { SaveResult } from "../attempts";
import { createOutbox, type Batch, type OutboxStatus } from "../conversation/outbox";
import { WordScores } from "../practice/Card";
import type { ModelVoice } from "../practice/model-voice";
import { RecorderControls, useRecorder } from "../practice/recorder";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";

/** What an exercise needs to be answered aloud. */
export interface Speech {
  scorer: Scorer;
  voice: ModelVoice;
  /** Where its recordings count: only `free-practice` feeds the Error Profile. */
  activity: Activity;
  /** Called with every scored recording. */
  keep: (attempts: AttemptSubmission[]) => void;
}

/** Longest answer with one corrected sentence. */
export const SENTENCE_SECONDS = 30;

/** Saves an exercise's recordings in the background; `id` names them, so one sent again is stored once. */
export function useRecordings(save: (batch: Batch) => Promise<SaveResult>, id: string) {
  const [status, setStatus] = useState<OutboxStatus>({ waiting: 0, sending: false, lost: 0 });
  const live = useRef(true);
  const batches = useRef(0);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const outbox = useMemo(() => createOutbox(save, (s) => live.current && setStatus(s)), []);
  return {
    status,
    keep: (attempts: AttemptSubmission[]) => outbox.add({ batchId: `${id}-${++batches.current}`, attempts }),
    retry: () => void outbox.flush(),
  };
}

/**
 * Records free speech until the Learner taps Done. Azure gets no reference
 * text: with the right sentence as the reference it would tend to hear it.
 */
export function Speak(props: {
  speech: Speech;
  signIn: string;
  seconds: number;
  /** The label of the button that starts the recording. */
  label: string;
  /** There is an answer already: the button to go on comes first. */
  next?: ComponentChildren;
  /** Shows the time left instead of the time spoken: the limit is part of the exercise. */
  countdown?: boolean;
  /** `timings`: when each word was said, over the whole recording. */
  heard: (attempts: AttemptSubmission[], timings: SpokenWord[]) => void;
}) {
  const { speech, signIn, seconds, label, next, countdown = false, heard } = props;
  const [elapsed, setElapsed] = useState(0);
  const stop = useRef<AbortController | null>(null);
  const recorder = useRecorder(
    async (cancel) => {
      speech.voice.stop();
      setElapsed(0);
      stop.current = new AbortController();
      const segments = await speech.scorer.scoreFreeSpeech({ stop: stop.current.signal, cancel, maxSeconds: seconds, onListening: () => setElapsed(0) });
      return { attempts: freeSpeechSubmissions(segments, speech.activity), timings: segments.flatMap((s) => s.timings) };
    },
    ({ attempts, timings }) => {
      speech.keep(attempts);
      heard(attempts, timings);
    },
  );
  const recording = recorder.phase.kind === "recording";
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  return (
    <RecorderControls
      recorder={recorder}
      signIn={signIn}
      prompt={countdown ? strings.speaking.timeLeft(Math.max(0, seconds - elapsed)) : strings.diagnosis.freeElapsed(elapsed)}
      whileRecording={<button type="button" class="primary" onClick={() => stop.current?.abort()}>{strings.practice.promptDone}</button>}
    >
      {next}
      <button type="button" class={next ? "" : "primary"} onClick={() => void recorder.start()}>{label}</button>
    </RecorderControls>
  );
}

/** What was heard, as one text. */
export function transcript(attempts: readonly AttemptSubmission[]): string {
  // Azure can leave the display text empty.
  return attempts.map(({ attempt }) => attempt.recognizedText || attempt.words.map((w) => w.word).join(" ")).join(" ").trim();
}

/** The transcript as an answer to an exercise. */
export const spokenAnswer = (attempts: readonly AttemptSubmission[]) => transcript(attempts).slice(0, MAX_GRAMMAR_ANSWER);

/** The pronunciation of an answer: extra to the grammar, so it opens with a tap. */
export function Pronunciation({ attempts }: { attempts: readonly AttemptSubmission[] }) {
  const words = attempts.reduce((n, { attempt }) => n + attempt.words.length, 0);
  if (words === 0) return null;
  const score = attempts.reduce((sum, { attempt }) => sum + attempt.scores.pronunciation * attempt.words.length, 0) / words;
  return (
    <details class="rule">
      <summary>{strings.grammar.speaking.pronunciation(Math.round(score))}</summary>
      {attempts.map((a, i) => <WordScores key={i} attempt={a.attempt} />)}
    </details>
  );
}
