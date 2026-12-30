import {
  heardInstead,
  isWeak,
  weakPhonemes,
  type Activity,
  type Attempt,
  type AttemptScores,
  type PhonemeScore,
  type WordScore,
} from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import type { SaveResult } from "./attempts";
import { Listening } from "./practice/recorder";
import { micPermission, openMicrophone, stopStream, type MicPermission } from "./scoring/microphone";
import { ScoreError, type ScoreFailure, type Scored, type Scorer } from "./scoring/scorer";
import { strings } from "./strings";

/** Sentences full of typical Polish errors: /θ/, aspiration, /æ/–/e/, /i/–/ɪ/, final voicing. */
const SENTENCES = [
  "I think it takes three minutes to deploy.",
  "Pete put the big bag in the back of the cab.",
  "We need to sit down and ship it this week.",
  "The server crashed, so we rolled back the release.",
];
const CUSTOM = "custom";

type Phase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  | { kind: "recording"; controller: AbortController; done?: AbortController }
  | { kind: "scored"; scored: Scored; saved: SaveResult | "saving" }
  | { kind: "failed"; failure: ScoreFailure };

export function ScoreTest(props: {
  scorer: Scorer;
  signIn: string;
  /** Stores the scored Attempt; the result is shown under the score. */
  save: (scored: Scored, activity: Activity) => Promise<SaveResult>;
}) {
  const { scorer, signIn, save } = props;
  const [choice, setChoice] = useState(SENTENCES[0]!);
  const [custom, setCustom] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [mic, setMic] = useState<MicPermission | null>(null);
  // Off by default: a test recording is not natural speech unless the Learner says so.
  const [practice, setPractice] = useState(false);
  const live = useRef(true);
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    void micPermission().then(setMic);
    return () => {
      live.current = false;
      // Leaving the screen stops the microphone.
      running.current?.abort();
    };
  }, []);

  const sentence = (choice === CUSTOM ? custom : choice).trim();
  const recording = phase.kind === "recording";

  async function record(micAllowed = mic === "granted") {
    if (!sentence || recording) return;
    if (!micAllowed) {
      setPhase({ kind: "explain-mic" });
      return;
    }
    const controller = new AbortController();
    const done = new AbortController();
    running.current = controller;
    setPhase({ kind: "recording", controller });
    try {
      const scored = await scorer.score(sentence, controller.signal, {
        done: done.signal,
        onListening: () => live.current && !controller.signal.aborted && setPhase({ kind: "recording", controller, done }),
      });
      setMic("granted");
      if (!live.current) return;
      await store(scored);
    } catch (error) {
      if (!live.current || controller.signal.aborted) {
        if (live.current) setPhase({ kind: "idle" });
        return;
      }
      const failure: ScoreFailure =
        error instanceof ScoreError ? error.failure : { kind: "unreadable", details: String(error) };
      if (failure.kind === "mic-denied") setMic("denied");
      setPhase({ kind: "failed", failure });
    }
  }

  /** Saves the scored recording; a failed save can be tried again from its message. */
  async function store(scored: Scored) {
    setPhase({ kind: "scored", scored, saved: "saving" });
    const saved = await save(scored, practice ? "free-practice" : "scoring-test").catch((): SaveResult => ({ kind: "unreachable" }));
    // Only if this is still the recording on screen.
    if (live.current) setPhase((p) => (p.kind === "scored" && p.scored === scored ? { ...p, saved } : p));
  }

  async function allowMic() {
    const result = await openMicrophone();
    if (!result.ok) {
      setMic(result.reason === "mic-denied" ? "denied" : mic);
      setPhase({ kind: "failed", failure: { kind: result.reason } });
      return;
    }
    stopStream(result.stream);
    setMic("granted");
    await record(true);
  }

  return (
    <section class="card">
      <h2>{strings.testTitle}</h2>
      <p class="muted">{strings.testIntro}</p>

      <label class="field">
        <span>{strings.sentenceLabel}</span>
        <select
          value={choice}
          disabled={recording}
          onChange={(e) => setChoice((e.target as HTMLSelectElement).value)}
        >
          {SENTENCES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
          <option value={CUSTOM}>{strings.customSentence}</option>
        </select>
      </label>
      {choice === CUSTOM && (
        <label class="field">
          <span>{strings.customSentenceLabel}</span>
          <input
            type="text"
            lang="en"
            value={custom}
            disabled={recording}
            onInput={(e) => setCustom((e.target as HTMLInputElement).value)}
          />
        </label>
      )}

      <label class="check">
        <input
          type="checkbox"
          checked={practice}
          disabled={recording}
          onChange={(e) => setPractice((e.target as HTMLInputElement).checked)}
        />
        <span>{strings.countAsPractice}</span>
      </label>

      <p class="sentence" lang="en">{sentence}</p>

      {phase.kind === "explain-mic" ? (
        <div class="notice">
          <h3>{strings.micTitle}</h3>
          <p>{strings.micBody}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={allowMic}>{strings.micAllow}</button>
            <button type="button" onClick={() => setPhase({ kind: "idle" })}>{strings.cancel}</button>
          </div>
        </div>
      ) : recording ? (
        <Listening prompt={strings.listening} done={phase.done} cancel={() => phase.controller.abort()} />
      ) : (
        <div class="actions">
          <button type="button" class="primary" disabled={!sentence} onClick={() => void record()}>
            {phase.kind === "scored" ? strings.recordAgain : strings.record}
          </button>
        </div>
      )}

      {phase.kind === "failed" && <Failure failure={phase.failure} signIn={signIn} />}
      {phase.kind === "scored" && (
        <SaveStatus saved={phase.saved} signIn={signIn} retry={() => void store(phase.scored)} />
      )}
      {phase.kind === "scored" && <Result scored={phase.scored} />}
    </section>
  );
}

export function Failure({ failure, signIn }: { failure: ScoreFailure; signIn: string }) {
  return (
    <div class="problem notice" role="alert">
      <h3>{strings.failedTitle}</h3>
      <p>{failureText(failure)}</p>
      {failure.kind === "azure" && failure.details && <p class="muted small">{failure.details}</p>}
      {failure.kind === "unreadable" && <p class="muted small">{failure.details}</p>}
      {(failure.kind === "signed-out" || failure.kind === "unreachable") && (
        <div class="actions">
          <a class="button" href={signIn}>{strings.signIn}</a>
        </div>
      )}
    </div>
  );
}

function SaveStatus(props: { saved: SaveResult | "saving"; signIn: string; retry: () => void }) {
  const { saved, signIn, retry } = props;
  const s = strings.save;
  if (saved === "saving") return <p class="muted small" aria-live="polite">{s.saving}</p>;
  if (saved.kind === "saved") return <p class="muted small" aria-live="polite">{s.saved}</p>;
  return (
    <div class="problem notice" role="alert">
      <p>{saveFailureText(saved)}</p>
      <div class="actions">
        {saved.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
        {/* An error answer means nothing was stored. After a lost answer (unreachable) it may have been: saving again can then store it twice. */}
        <button type="button" onClick={retry}>{s.retry}</button>
      </div>
    </div>
  );
}

function saveFailureText(saved: Exclude<SaveResult, { kind: "saved" }>): string {
  const s = strings.save;
  switch (saved.kind) {
    case "signed-out":
      return s.signedOut;
    case "unreachable":
      return s.unreachable;
    case "error":
      if (saved.error === "daily_limit") return s.dailyLimit;
      if (saved.error === "storage_not_configured") return s.notConfigured;
      return s.server(saved.status);
  }
}

function failureText(failure: ScoreFailure): string {
  const f = strings.failure;
  switch (failure.kind) {
    case "server":
      if (failure.error === "azure_not_configured") return f.azureNotConfigured;
      if (failure.error === "azure_unavailable") return f.azureUnavailable;
      return f.server(failure.status);
    case "azure":
      return f.azure(failure.code);
    case "other-words":
      return f.otherWords(failure.heard);
    default:
      return f[failure.kind];
  }
}

function Result({ scored }: { scored: Scored }) {
  const { attempt } = scored;
  return (
    <div class="result">
      <Scores scores={attempt.scores} />
      <p class="muted" lang="en">{strings.heard(attempt.recognizedText)}</p>
      <WeakList attempt={attempt} />
      <h3>{strings.wordsTitle}</h3>
      <ol class="words" lang="en">
        {attempt.words.map((word, i) => (
          <Word key={i} word={word} />
        ))}
      </ol>
      <Raw raw={scored.raw} />
    </div>
  );
}

const SCORE_KEYS = ["pronunciation", "accuracy", "fluency", "completeness", "prosody"] as const;

function Scores({ scores }: { scores: AttemptScores }) {
  return (
    <dl class="scores">
      {SCORE_KEYS.map((key) =>
        scores[key] === null ? null : (
          <div key={key} class={band(scores[key])}>
            <dt>{strings.scores[key]}</dt>
            <dd>{Math.round(scores[key])}</dd>
          </div>
        ),
      )}
    </dl>
  );
}

function WeakList({ attempt }: { attempt: Attempt }) {
  const weak = weakPhonemes(attempt);
  return (
    <>
      <h3>{strings.weakTitle}</h3>
      {weak.length === 0 ? (
        <p>{strings.noWeak}</p>
      ) : (
        <ul class="weak-list">
          {weak.map(({ word, phoneme }, i) => {
            const instead = heardInstead(phoneme);
            return (
              <li key={i}>
                <span class="ipa weak">/{phoneme.phoneme}/</span> {Math.round(phoneme.accuracy)}{" "}
                <span lang="en">{strings.inWord(word.word)}</span>:{" "}
                {instead ? strings.soundedLike(instead.phoneme) : strings.noClearSubstitute}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Word({ word }: { word: WordScore }) {
  const label = strings.errorType[word.errorType];
  return (
    <li class={`word ${band(word.accuracy)}`}>
      <div class="word-head">
        <strong>{word.word}</strong> <span>{Math.round(word.accuracy)}</span>
        {label && <span class="badge">{label}</span>}
      </div>
      {word.phonemes.length > 0 && (
        <div class="phonemes">
          {word.phonemes.map((p, i) => (
            <Phoneme key={i} phoneme={p} />
          ))}
        </div>
      )}
    </li>
  );
}

function Phoneme({ phoneme }: { phoneme: PhonemeScore }) {
  const weak = isWeak(phoneme);
  const instead = weak ? heardInstead(phoneme) : null;
  return (
    <span class={`phoneme ${weak ? "weak" : ""}`}>
      <span class="ipa">/{phoneme.phoneme}/</span>
      <span class="phoneme-score">{Math.round(phoneme.accuracy)}</span>
      {instead && <span class="instead">→ /{instead.phoneme}/</span>}
    </span>
  );
}

function Raw({ raw }: { raw: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <details class="raw">
      <summary>{strings.rawTitle}</summary>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(raw).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? strings.copied : strings.copyRaw}
      </button>
      <pre>{raw}</pre>
    </details>
  );
}

function band(score: number): string {
  return score < 60 ? "weak" : score < 80 ? "fair" : "good";
}
