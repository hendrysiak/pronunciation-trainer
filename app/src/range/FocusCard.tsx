import { freeSpeechSubmissions, type RangeItem } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { SaveResult } from "../attempts";
import { createOutbox, type Batch, type OutboxStatus } from "../conversation/outbox";
import { SavingNote } from "../conversation/SavingNote";
import type { ModelVoice } from "../practice/model-voice";
import { Failure } from "../ScoreTest";
import { micPermission, openMicrophone, stopStream } from "../scoring/microphone";
import { ScoreError, type ScoreFailure, type Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { FocusItemInfo } from "./FocusItemInfo";

/** Sentences of the Learner's own that finish the card. */
const SENTENCES = 2;
const SENTENCE_SECONDS = 30;

type Phase =
  | { kind: "idle" }
  | { kind: "explain-mic" }
  | { kind: "speaking"; stop: AbortController; cancel: AbortController }
  | { kind: "failed"; failure: ScoreFailure };

/**
 * A new Focus Item before its first conversation: what it means, examples to
 * hear, and 2–3 sentences of the Learner's own said aloud. They are scored and
 * saved as Free Practice, but do not count as a use of the item.
 */
export function FocusCard(props: {
  item: RangeItem;
  title: string;
  scorer: Scorer;
  voice: ModelVoice;
  signIn: string;
  save: (batch: Batch) => Promise<SaveResult>;
  /** `finished` when the Learner said enough sentences; otherwise the item stays new. */
  next: (finished: boolean) => void;
}) {
  const { item, title, scorer, voice, signIn, save, next } = props;
  const t = strings.focus;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [said, setSaid] = useState<string[]>([]);
  const [saving, setSaving] = useState<OutboxStatus>({ waiting: 0, sending: false, lost: 0 });
  const top = useRef<HTMLElement>(null);
  const live = useRef(true);
  const running = useRef<AbortController | null>(null);
  const outbox = useMemo(() => createOutbox(save, (s) => live.current && setSaving(s)), []);

  // The button that led here can be far down the page.
  useEffect(() => top.current?.scrollIntoView({ block: "start" }), []);
  useEffect(
    () => () => {
      live.current = false;
      running.current?.abort();
      voice.stop();
    },
    [],
  );

  async function speak(micAllowed?: boolean) {
    // The microphone must not hear the examples.
    voice.stop();
    if (!(micAllowed ?? (await micPermission()) === "granted")) return setPhase({ kind: "explain-mic" });
    const stop = new AbortController();
    const cancel = new AbortController();
    running.current = cancel;
    setPhase({ kind: "speaking", stop, cancel });
    try {
      const scored = await scorer.scoreFreeSpeech({ stop: stop.signal, cancel: cancel.signal, maxSeconds: SENTENCE_SECONDS });
      if (!live.current) return;
      const attempts = freeSpeechSubmissions(scored, "free-practice");
      outbox.add({ batchId: `${id}-${said.length + 1}`, attempts });
      setSaid([...said, attempts.map((a) => a.attempt.recognizedText).join(" ")]);
      setPhase({ kind: "idle" });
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
    await speak(true);
  }

  const finished = said.length >= SENTENCES;
  const speaking = phase.kind === "speaking";
  return (
    <section class="card focus" ref={top}>
      <p class="muted small">{title}</p>
      <h2 lang="en">{item.title}</h2>
      <FocusItemInfo item={item} voice={voice} disabled={speaking} />
      <h3>{t.yourTurn}</h3>
      <p class="muted small">{t.yourTurnHint}</p>
      {said.length > 0 && <ol class="examples" lang="en">{said.map((s, i) => <li key={i}>{s}</li>)}</ol>}

      {phase.kind === "explain-mic" ? (
        <div class="notice">
          <h3>{strings.micTitle}</h3>
          <p>{strings.micBody}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => void allowMic()}>{strings.micAllow}</button>
            <button type="button" onClick={() => setPhase({ kind: "idle" })}>{strings.cancel}</button>
          </div>
        </div>
      ) : phase.kind === "speaking" ? (
        <div class="notice" aria-live="polite">
          <p class="listening">{strings.listening}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => phase.stop.abort()}>{strings.talk.done}</button>
            <button type="button" onClick={() => phase.cancel.abort()}>{strings.cancel}</button>
          </div>
        </div>
      ) : (
        <>
          {phase.kind === "failed" && <Failure failure={phase.failure} signIn={signIn} />}
          <div class="actions">
            {finished && <button type="button" class="primary" onClick={() => next(true)}>{t.continue}</button>}
            <button type="button" class={finished ? "" : "primary"} onClick={() => void speak()}>{said.length === 0 ? t.say : t.sayAnother}</button>
            {!finished && <button type="button" onClick={() => next(false)}>{t.later}</button>}
          </div>
        </>
      )}
      <SavingNote status={saving} retry={() => void outbox.flush()} />
    </section>
  );
}
