import {
  diagnosisProgress,
  FREE_SPEECH_SECONDS,
  freeSpeechSubmissions,
  nextStep,
  partKey,
  REPEAT_REQUESTS,
  weakPhonemes,
  type AttemptSubmission,
  type DiagnosisPart,
  type DiagnosisPlan,
  type DiagnosisResponse,
  type GrammarTextRequest,
  type RepeatRequests,
} from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { answerLines } from "../grammar/queue";
import { Listening } from "../practice/recorder";
import { Failure } from "../ScoreTest";
import { micPermission, openMicrophone, stopStream } from "../scoring/microphone";
import { ScoreError, type ScoreFailure, type Scored, type Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { checkFreshChunk, startDiagnosis, updateDiagnosis, type DiagnosisChange, type DiagnosisResult } from "./api";

type Problem = Exclude<DiagnosisResult, { kind: "ok" }>;

type Phase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  | { kind: "recording"; controller: AbortController; done?: AbortController }
  | { kind: "speaking"; stop: AbortController; cancel: AbortController; startedAt: number; phrases: string[] }
  | { kind: "scored"; scored: Scored[] }
  | { kind: "failed"; failure: ScoreFailure };

/**
 * A Pronunciation Diagnosis from start to end. The server keeps every part as
 * it is submitted, so closing the app is a pause: starting again the same day
 * continues at the next unfinished part.
 */
export function Diagnosis(props: {
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  /** Has Claude check the grammar of the free speech. */
  analyse: (text: GrammarTextRequest) => void;
  /** Say every word of the Word List: Part A of a Skills Audit. */
  allWords?: boolean;
  /** The diagnosis is completed: show the updated Error Profile. */
  onDone: () => void;
  onPause: () => void;
}) {
  const { apiUrl, signIn, scorer, analyse, allWords = false, onDone, onPause } = props;
  const [body, setBody] = useState<DiagnosisResponse | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState(0);
  /** Fresh Passage parts Whisper could not check; they still count for everything else. */
  const [unchecked, setUnchecked] = useState(0);
  /** A Fresh Passage recording whose part may or may not be stored: the answer was lost. */
  const unsure = useRef<{ index: number; audio: Blob | undefined } | null>(null);

  useEffect(() => {
    let live = true;
    setProblem(null);
    void startDiagnosis(apiUrl, allWords).then((r) => {
      if (!live) return;
      if (r.kind !== "ok") return setProblem(r);
      setBody(r.body);
      const held = unsure.current;
      unsure.current = null;
      if (held && r.body.diagnosis.done.freshChunks.includes(held.index)) void check(r.body.diagnosis.id, held.index, held.audio);
    });
    return () => {
      live = false;
    };
  }, [apiUrl, load]);

  /** Saves a part; a Fresh Passage recording then goes to Whisper while the diagnosis continues. */
  async function submit(part: DiagnosisPart, attempts: AttemptSubmission[], audio: Blob | undefined) {
    const { id, plan } = body!.diagnosis;
    const stored = await change({ part, attempts });
    const spoken = stored && part.kind === "free-speech" ? answerLines(plan.topic.prompt, attempts) : null;
    if (spoken) analyse({ id: `${id}-free`, source: "diagnosis", lines: spoken });
    if (part.kind !== "fresh") return;
    if (stored) void check(id, part.index, audio);
    else unsure.current = { index: part.index, audio };
  }

  async function check(id: string, index: number, audio: Blob | undefined) {
    if (!audio || !(await checkFreshChunk(apiUrl, id, index, audio))) setUnchecked((n) => n + 1);
  }

  /** True when the change is stored. */
  async function change(c: DiagnosisChange): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    const r = await updateDiagnosis(apiUrl, body!.diagnosis.id, c).catch((): DiagnosisResult => ({ kind: "unreachable" }));
    setBusy(false);
    if (r.kind === "ok") {
      setBody(r.body);
      return true;
    }
    // Saved by an earlier try whose answer was lost: read where the diagnosis stands.
    if (r.kind === "error" && r.error === "already_done") {
      setLoad((n) => n + 1);
      return true;
    }
    setProblem(r);
    return false;
  }

  const step = body && nextStep(body.diagnosis);
  // Every part and both answers are in: complete it and show the profile.
  useEffect(() => {
    if (!body || step?.kind !== "finish" || busy || problem) return;
    void (async () => {
      setBusy(true);
      const r = await updateDiagnosis(apiUrl, body.diagnosis.id, { complete: true }).catch(
        (): DiagnosisResult => ({ kind: "unreachable" }),
      );
      setBusy(false);
      if (r.kind === "ok" || (r.kind === "error" && r.error === "completed")) onDone();
      else setProblem(r);
    })();
  }, [body, step?.kind, busy, problem]);

  if (!body) {
    return problem ? (
      <ProblemCard problem={problem} signIn={signIn} retry={() => setLoad((n) => n + 1)} back={onPause} />
    ) : (
      <p aria-busy="true">{strings.diagnosis.loading}</p>
    );
  }

  const d = strings.diagnosis;
  const progress = diagnosisProgress(body.diagnosis);
  return (
    <section class="card diagnosis">
      <div class="diagnosis-head">
        <h2>{d.cardTitle}</h2>
        <button type="button" onClick={onPause} disabled={busy}>{d.pause}</button>
      </div>
      <progress max={progress.total} value={progress.done} aria-label={d.progressLabel} />
      <p class="muted small">{d.progress(progress.done, progress.total)} · {d.pauseHint}</p>
      {problem && <ProblemCard problem={problem} signIn={signIn} retry={() => setLoad((n) => n + 1)} />}
      {unchecked > 0 && <p class="muted small" role="status">{d.unchecked(unchecked)}</p>}

      {step!.kind === "finish" ? (
        <p aria-busy="true">{d.finishing}</p>
      ) : step!.kind === "questions" ? (
        <Questions busy={busy} save={(answers) => void change({ answers })} />
      ) : (
        <Recorder
          key={partKey(step!)}
          part={step!}
          plan={body.diagnosis.plan}
          chunks={body.passage.chunks}
          freshChunks={body.fresh?.chunks ?? []}
          scorer={scorer}
          signIn={signIn}
          busy={busy}
          submit={(attempts, audio) => void submit(step as DiagnosisPart, attempts, audio)}
        />
      )}
    </section>
  );
}

/** One part: record (again as often as needed), then submit. */
function Recorder(props: {
  part: DiagnosisPart;
  plan: DiagnosisPlan;
  chunks: string[];
  freshChunks: string[];
  scorer: Scorer;
  signIn: string;
  busy: boolean;
  submit: (attempts: AttemptSubmission[], audio: Blob | undefined) => void;
}) {
  const { part, plan, chunks, freshChunks, scorer, signIn, busy, submit } = props;
  const d = strings.diagnosis;
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [now, setNow] = useState(Date.now());
  const live = useRef(true);
  const running = useRef<AbortController[]>([]);

  useEffect(
    () => () => {
      live.current = false;
      // Leaving the part (or the screen) stops the microphone and keeps nothing.
      running.current.forEach((c) => c.abort());
    },
    [],
  );
  useEffect(() => {
    if (phase.kind !== "speaking") return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [phase.kind]);

  const text =
    part.kind === "chunk"
      ? chunks[part.index]!
      : part.kind === "fresh"
        ? freshChunks[part.index]!
        : part.kind === "words"
          ? `${plan.wordGroups[part.index]!.join(", ")}.`
          : "";

  async function record(micAllowed?: boolean) {
    if (!(micAllowed ?? (await micPermission()) === "granted")) return setPhase({ kind: "explain-mic" });
    try {
      if (part.kind === "free-speech") {
        const stop = new AbortController();
        const cancel = new AbortController();
        running.current = [stop, cancel];
        const phrases: string[] = [];
        setPhase({ kind: "speaking", stop, cancel, startedAt: Date.now(), phrases });
        const scored = await scorer.scoreFreeSpeech({
          stop: stop.signal,
          cancel: cancel.signal,
          maxSeconds: FREE_SPEECH_SECONDS.max,
          onPhrase: (p) => live.current && setPhase((s) => (s.kind === "speaking" ? { ...s, phrases: [...s.phrases, p] } : s)),
        });
        if (live.current) setPhase({ kind: "scored", scored });
      } else {
        const controller = new AbortController();
        const done = new AbortController();
        running.current = [controller];
        setPhase({ kind: "recording", controller });
        const scored = await scorer.score(text, controller.signal, {
          withAudio: part.kind === "fresh",
          done: done.signal,
          onListening: () => live.current && !controller.signal.aborted && setPhase({ kind: "recording", controller, done }),
        });
        if (live.current) setPhase({ kind: "scored", scored: [scored] });
      }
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

  function attempts(scored: Scored[]): AttemptSubmission[] {
    if (part.kind === "free-speech") return freeSpeechSubmissions(scored);
    const [one] = scored;
    return [{ activity: "diagnosis", audioSeconds: one!.audioSeconds, attempt: one!.attempt }];
  }

  const title =
    part.kind === "chunk"
      ? d.chunkTitle(part.index + 1, plan.chunkCount)
      : part.kind === "fresh"
        ? d.freshTitle(part.index + 1, plan.fresh?.chunkCount ?? 0)
        : part.kind === "words"
        ? d.wordsTitle(part.index + 1, plan.wordGroups.length)
        : d.freeTitle;
  const hint =
    part.kind === "chunk" ? d.chunkHint : part.kind === "fresh" ? d.freshHint : part.kind === "words" ? d.wordsHint : d.freeHint(FREE_SPEECH_SECONDS.min, FREE_SPEECH_SECONDS.max);

  return (
    <div class="part">
      <h3>{title}</h3>
      <p class="muted small">{hint}</p>
      {part.kind === "fresh" && <p class="muted small">{plan.keepRecording ? d.freshKept : d.freshChecked}</p>}
      {part.kind === "free-speech" ? (
        <p class="sentence topic" lang="en">{plan.topic.prompt}</p>
      ) : (
        <p class="sentence" lang="en">{text}</p>
      )}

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
        <Listening prompt={strings.listening} done={phase.done} cancel={() => phase.controller.abort()} />
      ) : phase.kind === "speaking" ? (
        <div class="notice" aria-live="polite">
          <p class="listening">{d.freeElapsed((now - phase.startedAt) / 1000)}</p>
          {(now - phase.startedAt) / 1000 < FREE_SPEECH_SECONDS.min && <p class="muted small">{d.freeTooShort}</p>}
          {phase.phrases.length > 0 && <p class="muted small" lang="en">… {phase.phrases.at(-1)}</p>}
          <div class="actions">
            <button type="button" class="primary" onClick={() => phase.stop.abort()}>{d.freeStop}</button>
            <button type="button" onClick={() => phase.cancel.abort()}>{strings.cancel}</button>
          </div>
        </div>
      ) : (
        <div class="actions">
          {phase.kind === "scored" && (
            <button type="button" class="primary" disabled={busy} onClick={() => submit(attempts(phase.scored), phase.scored[0]?.audio)}>
              {busy ? d.submitting : d.submit}
            </button>
          )}
          <button type="button" class={phase.kind === "scored" ? "" : "primary"} disabled={busy} onClick={() => void record()}>
            {phase.kind === "scored" ? d.recordAgain : part.kind === "free-speech" ? d.freeStart : d.record}
          </button>
        </div>
      )}

      {phase.kind === "failed" && <Failure failure={phase.failure} signIn={signIn} />}
      {phase.kind === "scored" && <Summary scored={phase.scored} free={part.kind === "free-speech"} />}
    </div>
  );
}

/** A short look at the recording before it is used: the score, weak sounds, and for free speech the transcript. */
function Summary({ scored, free }: { scored: Scored[]; free: boolean }) {
  const d = strings.diagnosis;
  const words = scored.reduce((n, s) => n + s.attempt.words.length, 0);
  const score = scored.reduce((n, s) => n + s.attempt.scores.pronunciation * s.attempt.words.length, 0) / Math.max(1, words);
  const weak = scored.flatMap((s) => weakPhonemes(s.attempt));
  return (
    <div class="result">
      <p>{d.scoreLine(score)}</p>
      {free ? (
        <p class="muted" lang="en">{d.freeHeard}: “{scored.map((s) => s.attempt.recognizedText).join(" ")}”</p>
      ) : (
        <p class="muted" lang="en">{strings.heard(scored[0]!.attempt.recognizedText)}</p>
      )}
      {weak.length > 0 && (
        <p class="small">
          {strings.weakTitle}:{" "}
          {weak.slice(0, 8).map(({ word, phoneme }, i) => (
            <span key={i} class="ipa weak">/{phoneme.phoneme}/ <span lang="en">{word.word}</span>{" "}</span>
          ))}
        </p>
      )}
    </div>
  );
}

function Questions({ busy, save }: { busy: boolean; save: (answers: { repeatRequests: RepeatRequests; confidence: number }) => void }) {
  const d = strings.diagnosis;
  const [repeat, setRepeat] = useState<RepeatRequests | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  return (
    <div class="part questions">
      <h3>{d.questionsTitle}</h3>
      <fieldset>
        <legend>{d.repeatQuestion}</legend>
        {REPEAT_REQUESTS.map((r) => (
          <label key={r} class="check">
            <input type="radio" name="repeat" checked={repeat === r} onChange={() => setRepeat(r)} />
            <span>{d.repeatOptions[r]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{d.confidenceQuestion}</legend>
        <div class="scale">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-pressed={confidence === n} onClick={() => setConfidence(n)}>{n}</button>
          ))}
        </div>
      </fieldset>
      <div class="actions">
        <button
          type="button"
          class="primary"
          disabled={busy || repeat === null || confidence === null}
          onClick={() => save({ repeatRequests: repeat!, confidence: confidence! })}
        >
          {busy ? d.submitting : d.saveAnswers}
        </button>
      </div>
    </div>
  );
}

function ProblemCard(props: { problem: Problem; signIn: string; retry: () => void; back?: () => void }) {
  const { problem, signIn, retry, back } = props;
  const f = strings.diagnosis.failure;
  const message =
    problem.kind === "error"
      ? problem.error && problem.error in f && problem.error !== "server"
        ? (f[problem.error as keyof typeof f] as string)
        : f.server(problem.status)
      : f[problem.kind];
  return (
    <div class="problem notice" role="alert">
      <p>{message}</p>
      <div class="actions">
        {problem.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
        <button type="button" onClick={retry}>{strings.retry}</button>
        {back && <button type="button" onClick={back}>{strings.diagnosis.back}</button>}
      </div>
    </div>
  );
}
