import {
  cardScore,
  freeSpeechSubmissions,
  practiceSubmission,
  RESPONSE_SECONDS,
  soundToFix,
  type AttemptSubmission,
  type CatalogueItem,
} from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { Tip } from "../feedback/Tip";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { scoreText, WordScores } from "./Card";
import { RecorderControls, useRecorder } from "./recorder";

/** Attempts kept from one answer, so that a whole session, repeats included, fits in one request. */
const ATTEMPTS_PER_ANSWER = 6;

/** The last rung: a topic that invites the Target, answered in free speech and scored without a script. */
export function FreeResponse(props: {
  prompt: string;
  title: string;
  nextLabel: string;
  item: CatalogueItem;
  apiUrl: string;
  scorer: Scorer;
  signIn: string;
  /** Called with every scored answer. */
  keep: (submissions: AttemptSubmission[]) => void;
  next: () => void;
}) {
  const { prompt, title, nextLabel, item, apiUrl, scorer, signIn, keep, next } = props;
  const p = strings.practice;
  const [answer, setAnswer] = useState<AttemptSubmission[] | null>(null);
  const [seconds, setSeconds] = useState(0);
  const stop = useRef<AbortController | null>(null);
  const recorder = useRecorder(
    async (cancel) => {
      setAnswer(null);
      setSeconds(0);
      stop.current = new AbortController();
      const segments = await scorer.scoreFreeSpeech({ stop: stop.current.signal, cancel, maxSeconds: RESPONSE_SECONDS });
      return freeSpeechSubmissions(segments, "targeted-practice", ATTEMPTS_PER_ANSWER).map((s) => practiceSubmission(item, s));
    },
    (submissions) => {
      keep(submissions);
      setAnswer(submissions);
    },
  );
  const recording = recorder.phase.kind === "recording";
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  const score = answer && cardScore(item, answer.map((s) => s.attempt));

  return (
    <div class="part">
      <h3>{title}</h3>
      <p class="muted small">{p.promptHint(RESPONSE_SECONDS)}</p>
      <p class="sentence" lang="en">{prompt}</p>
      <RecorderControls
        recorder={recorder}
        signIn={signIn}
        prompt={strings.diagnosis.freeElapsed(seconds)}
        whileRecording={<button type="button" class="primary" onClick={() => stop.current?.abort()}>{p.promptDone}</button>}
      >
        {answer ? (
          <>
            <button type="button" class="primary" onClick={next}>{nextLabel}</button>
            <button type="button" onClick={() => void recorder.start()}>{p.promptRepeat}</button>
          </>
        ) : (
          <button type="button" class="primary" onClick={() => void recorder.start()}>{p.promptStart}</button>
        )}
      </RecorderControls>
      {answer && (
        <div class="result" aria-live="polite">
          <p class={score === null ? "muted" : ""}>{scoreText(score, item)}</p>
          {answer.map((s, i) => (
            <div key={i}>
              <p class="muted" lang="en">{s.attempt.recognizedText}</p>
              <WordScores attempt={s.attempt} />
            </div>
          ))}
          <Tip apiUrl={apiUrl} item={item} submission={weakest(answer, item)} />
        </div>
      )}
    </div>
  );
}

/** The part of the answer with the sound most worth a tip. */
function weakest(answer: readonly AttemptSubmission[], item: CatalogueItem): AttemptSubmission {
  const score = (s: AttemptSubmission) => soundToFix([s.attempt], item)?.score ?? 101;
  return answer.reduce((a, b) => (score(b) < score(a) ? b : a));
}
