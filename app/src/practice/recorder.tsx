import { useEffect, useRef, useState } from "preact/hooks";
import { Failure } from "../ScoreTest";
import { micPermission, openMicrophone, stopStream } from "../scoring/microphone";
import { ScoreError, type ScoreFailure } from "../scoring/scorer";
import { strings } from "../strings";

type RecorderPhase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  /** `done` is there once the microphone is on, if the recording can be ended by hand. */
  | { kind: "recording"; controller: AbortController; done?: AbortController }
  | { kind: "failed"; failure: ScoreFailure };

export interface Recorder {
  phase: RecorderPhase;
  /** Records, after explaining the microphone if the browser is about to ask. */
  start: () => Promise<void>;
  allowMic: () => Promise<void>;
  cancel: () => void;
}

/** For a recording that the Learner can end with "I'm done". */
export interface Turn {
  done: AbortSignal;
  /** Call it once the microphone is on: the button shows from then. */
  onListening: () => void;
}

/**
 * One recording at a time, from the microphone question to the result.
 * `record` does the recording and scoring; `onResult` gets its result, unless it was
 * cancelled or the component is gone; `onFailed` hears why there is none.
 */
export function useRecorder<T>(
  record: (signal: AbortSignal, turn: Turn) => Promise<T>,
  onResult: (result: T) => void,
  onFailed?: (failure: ScoreFailure) => void,
): Recorder {
  const [phase, setPhase] = useState<RecorderPhase>({ kind: "idle" });
  const live = useRef(true);
  const running = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      live.current = false;
      running.current?.abort();
    },
    [],
  );

  async function run() {
    const controller = new AbortController();
    running.current = controller;
    const current = () => live.current && running.current === controller && !controller.signal.aborted;
    setPhase({ kind: "recording", controller });
    const done = new AbortController();
    const onListening = () => {
      if (current()) setPhase({ kind: "recording", controller, done });
    };
    try {
      const result = await record(controller.signal, { done: done.signal, onListening });
      if (!current()) return;
      setPhase({ kind: "idle" });
      onResult(result);
    } catch (error) {
      // A cancelled recording can end after the next one has started.
      if (!current()) return;
      if (error instanceof DOMException && error.name === "AbortError") return setPhase({ kind: "idle" });
      const failure: ScoreFailure = error instanceof ScoreError ? error.failure : { kind: "unreadable", details: String(error) };
      setPhase({ kind: "failed", failure });
      onFailed?.(failure);
    }
  }

  return {
    phase,
    async start() {
      if ((await micPermission()) !== "granted") return setPhase({ kind: "explain-mic" });
      await run();
    },
    async allowMic() {
      const result = await openMicrophone();
      if (!result.ok) return setPhase({ kind: "failed", failure: { kind: result.reason } });
      stopStream(result.stream);
      await run();
    },
    cancel() {
      running.current?.abort();
      setPhase({ kind: "idle" });
    },
  };
}

/** Shown while recording. With `done`, a button ends the recording, and the wait for the score is shown. */
export function Listening(props: {
  prompt: string;
  done: AbortController | undefined;
  cancel: () => void;
  children?: preact.ComponentChildren;
}) {
  const { prompt, done, cancel, children } = props;
  const [scoring, setScoring] = useState(false);
  return (
    <div class="notice" aria-live="polite">
      <p class={scoring ? "" : "listening"} aria-busy={scoring}>{scoring ? strings.scoring : prompt}</p>
      <div class="actions">
        {children}
        {done && !scoring && (
          <button
            type="button"
            class="primary"
            onClick={() => {
              setScoring(true);
              done.abort();
            }}
          >
            {strings.practice.promptDone}
          </button>
        )}
        <button type="button" onClick={cancel}>{strings.cancel}</button>
      </div>
    </div>
  );
}

/** What replaces the buttons while the microphone is explained or recording; `children` are shown otherwise. */
export function RecorderControls(props: {
  recorder: Recorder;
  signIn: string;
  /** What the Learner should do now, while recording. */
  prompt?: string;
  /** Shown before Cancel while recording, e.g. a button that ends free speech. */
  whileRecording?: preact.ComponentChildren;
  children: preact.ComponentChildren;
}) {
  const { recorder, signIn, prompt = strings.listening, whileRecording, children } = props;
  const { phase } = recorder;
  if (phase.kind === "explain-mic") {
    return (
      <div class="notice">
        <h3>{strings.micTitle}</h3>
        <p>{strings.micBody}</p>
        <div class="actions">
          <button type="button" class="primary" onClick={() => void recorder.allowMic()}>{strings.micAllow}</button>
          <button type="button" onClick={recorder.cancel}>{strings.cancel}</button>
        </div>
      </div>
    );
  }
  if (phase.kind === "recording") {
    return (
      <Listening prompt={prompt} done={phase.done} cancel={recorder.cancel}>{whileRecording}</Listening>
    );
  }
  return (
    <>
      <div class="actions">{children}</div>
      {phase.kind === "failed" && <Failure failure={phase.failure} signIn={signIn} />}
    </>
  );
}
