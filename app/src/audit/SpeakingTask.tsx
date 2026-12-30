import {
  CONVERSATION_LIMITS,
  freeSpeechSubmissions,
  MIN_SPEAKING_WORDS,
  saidWords,
  SPEAKING_TASK_SECONDS,
  speechPace,
  speechScores,
  type AttemptSubmission,
  type AuditView,
  type SpeakingTask as Task,
  type SpokenWord,
  type Turn,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import type { SaveResult } from "../attempts";
import { nextLine } from "../conversation/api";
import { createOutbox, type Batch, type OutboxStatus } from "../conversation/outbox";
import { SavingNote } from "../conversation/SavingNote";
import type { GrammarQueue } from "../grammar/queue";
import type { ModelVoice } from "../practice/model-voice";
import { RecorderControls, useRecorder } from "../practice/recorder";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import type { AuditQueue } from "./api";
import { AuditProblem } from "./AuditProblem";
import { Judgements } from "./Level";

type Scoring = { kind: "working" } | { kind: "failed"; problem: ApiProblem; kept: boolean } | { kind: "done"; audit: AuditView };

/**
 * One speaking task of Part A: 3–4 minutes with Claude as the partner. It works
 * like a conversation without its help: no underlined words, no phrases to use.
 * The recordings are saved as Free Practice; the whole talk is scored at the end.
 */
export function SpeakingTask(props: {
  auditId: string;
  task: Task;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  analyse: GrammarQueue["add"];
  queue: AuditQueue;
  onScored: (audit: AuditView) => void;
  onDone: () => void;
}) {
  const { auditId, task, apiUrl, signIn, scorer, voice, save, analyse, queue, onScored, onDone } = props;
  const t = strings.audit;
  const talk = strings.talk;
  /** One id for this try, so its recordings never mix with an earlier one's. */
  const tryId = useMemo(() => crypto.randomUUID(), []);
  const [lines, setLines] = useState<Turn[]>([{ speaker: "partner", text: task.opening }]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [heard, setHeard] = useState("");
  const [partner, setPartner] = useState<"idle" | "thinking" | ApiProblem>("idle");
  const [scoring, setScoring] = useState<Scoring | null>(null);
  const [saving, setSaving] = useState<OutboxStatus>({ waiting: 0, sending: false, lost: 0 });
  const live = useRef(true);
  const stop = useRef<AbortController | null>(null);
  const attempts = useRef<AttemptSubmission[]>([]);
  const recordings = useRef<SpokenWord[][]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const outbox = useMemo(() => createOutbox(save, (s) => live.current && setSaving(s)), []);

  useEffect(
    () => () => {
      live.current = false;
      voice.stop();
    },
    [],
  );
  useEffect(() => {
    void voice.play(lines.at(-1)!.text, false);
  }, [lines.filter((l) => l.speaker === "partner").length]);
  useEffect(() => {
    if (lines.length > 1) bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [lines.length]);
  useEffect(() => {
    if (startedAt === null || scoring) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [startedAt, scoring]);

  const recorder = useRecorder(
    async (cancel) => {
      voice.stop();
      setHeard("");
      setStartedAt((at) => at ?? Date.now());
      stop.current = new AbortController();
      return scorer.scoreFreeSpeech({
        stop: stop.current.signal,
        cancel,
        maxSeconds: CONVERSATION_LIMITS.utteranceSeconds,
        onPhrase: (phrase) => live.current && setHeard(phrase),
      });
    },
    (scored) => {
      const submissions = freeSpeechSubmissions(scored, "free-practice");
      attempts.current.push(...submissions);
      recordings.current.push(scored.flatMap((s) => s.timings));
      outbox.add({ batchId: `${tryId}-${recordings.current.length}`, attempts: submissions });
      const text = submissions.map(({ attempt }) => attempt.recognizedText || attempt.words.map((w) => w.word).join(" ")).join(" ").slice(0, CONVERSATION_LIMITS.learnerText);
      const history: Turn[] = [...lines, { speaker: "learner", text }];
      setLines(history);
      void answer(history);
    },
  );

  async function answer(history: Turn[]) {
    setPartner("thinking");
    const result = await nextLine(apiUrl, task, history, { openings: [], behaviour: null, interrupted: false, keepGoing: true });
    if (!live.current) return;
    if (result.kind !== "ok") return setPartner(result);
    const { line, said } = result.body;
    const heardAs = said === null ? history : [...history.slice(0, -1), { ...history.at(-1)!, text: said }];
    setLines([...heardAs, { speaker: "partner", text: line }]);
    setPartner("idle");
  }

  function finish() {
    voice.stop();
    setScoring({ kind: "working" });
    const id = `${auditId}-${task.kind}`;
    // A last question that was not answered says nothing about the Learner.
    const said = lines.at(-1)!.speaker === "partner" ? lines.slice(0, -1) : lines;
    analyse({ id, source: "conversation", lines: said });
    queue.add({ id, auditId, kind: task.kind, lines: said, pace: speechPace(recordings.current), scores: speechScores(attempts.current.map((a) => a.attempt)) }, (outcome) => {
      if (!live.current) return;
      if (outcome.kind !== "ok") return setScoring(outcome);
      onScored(outcome.body);
      setScoring({ kind: "done", audit: outcome.body });
    });
  }

  if (scoring) {
    const result = scoring.kind === "done" ? scoring.audit.speaking[task.kind] : null;
    return (
      <section class="card">
        <h2>{task.title}</h2>
        {scoring.kind === "working" ? (
          <p aria-busy="true">{t.scoring}</p>
        ) : scoring.kind === "failed" ? (
          <AuditProblem
            problem={scoring.problem}
            signIn={signIn}
            text={scoring.kept ? t.scoreKept : t.scoreLost}
            {...(scoring.kept
              ? {
                  retry: () => {
                    setScoring({ kind: "working" });
                    void queue.flush();
                  },
                }
              : {})}
          />
        ) : (
          result && <Judgements criteria={result.criteria} />
        )}
        <SavingNote status={saving} retry={() => void outbox.flush()} />
        <div class="actions">
          <button type="button" class={scoring.kind === "done" ? "primary" : ""} onClick={onDone}>{t.backToAudit}</button>
        </div>
      </section>
    );
  }

  const seconds = startedAt === null ? 0 : (now - startedAt) / 1000;
  const words = saidWords(lines);
  const recording = recorder.phase.kind === "recording";
  const over = seconds >= SPEAKING_TASK_SECONDS.max;
  const enough = words >= MIN_SPEAKING_WORDS;
  return (
    <section class="card talk">
      <h2>{task.title}</h2>
      <p>{task.brief}</p>
      <p class="muted small">{startedAt === null ? t.speakingHint : t.elapsed(seconds, SPEAKING_TASK_SECONDS.min, SPEAKING_TASK_SECONDS.max)}</p>
      <ol class="chat" aria-live="polite">
        {lines.map((line, i) => (
          <li key={i} class={line.speaker}>
            <span class="muted small">{line.speaker === "partner" ? talk.partner : t.you}</span>
            <p lang="en">{line.text}</p>
            {line.speaker === "partner" && !recording && (
              <div class="replay small">
                <button type="button" class="link" onClick={() => void voice.play(line.text, false)}>▶ {talk.replay}</button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {partner === "thinking" ? (
        <p class="muted" aria-busy="true">{talk.thinking}</p>
      ) : partner !== "idle" ? (
        <AuditProblem problem={partner} signIn={signIn} retry={() => void answer(lines)} text={t.noLine} />
      ) : (
        <RecorderControls
          recorder={recorder}
          signIn={signIn}
          prompt={heard ? `… ${heard}` : strings.listening}
          whileRecording={<button type="button" class="primary" onClick={() => stop.current?.abort()}>{talk.done}</button>}
        >
          {!over && <button type="button" class="primary" onClick={() => void recorder.start()}>{talk.speak}</button>}
        </RecorderControls>
      )}
      {!recording && partner !== "thinking" && (
        <>
          {over ? <p>{enough ? t.timeUp : t.tooShort}</p> : startedAt !== null && !enough && <p class="muted small">{t.sayMore}</p>}
          <div class="actions">
            {enough && <button type="button" class={over ? "primary" : ""} onClick={finish}>{t.finishTask}</button>}
            <button type="button" class="link" onClick={onDone}>{t.leaveTask}</button>
          </div>
        </>
      )}
      <div ref={bottom} />
    </section>
  );
}
