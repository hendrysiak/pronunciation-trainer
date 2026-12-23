import { MAX_PHRASE_SENTENCE, phraseHint, type AttemptSubmission, type LearnerPhrases, type PhraseCheckResponse, type PhraseResult, type PhraseSetItem } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import { SavingNote } from "../conversation/SavingNote";
import { Failure, Line } from "../grammar/Exercise";
import { Pronunciation, SENTENCE_SECONDS, Speak, transcript, useRecordings, type Speech } from "../grammar/Speech";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import { day, strings } from "../strings";
import { checkSentence } from "./api";
import { PhraseInfo } from "./PhraseInfo";
import type { PhraseTask } from "./PhrasesView";

/** An item said in this round, with the result of its first try: the one that counts. */
interface Done {
  item: PhraseSetItem;
  result: PhraseResult;
  /** When it comes back, `YYYY-MM-DD`; null when that is not known. */
  due: string | null;
}

/**
 * A round of Phrase Set items: the plainer wording is shown, the Learner says
 * the natural one in a sentence of their own, and Claude checks it. A new set
 * is shown first. An item that was missing comes back once, at the end.
 */
export function PhraseRound(props: {
  task: PhraseTask;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  /** Takes in the reviews after each check. */
  onReview: (phrases: LearnerPhrases) => void;
  /** Called when nothing is left and at least one item was said. */
  onRound: () => void;
  /** The due items for another round; null when there are none. */
  more: (() => void) | null;
  /** A step of the daily plan, which goes on afterwards. */
  inPlan?: boolean;
  onDone: () => void;
}) {
  const { task, apiUrl, signIn, scorer, voice, save, onReview, onRound, more, inPlan = false, onDone } = props;
  const p = strings.phrases;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [learning, setLearning] = useState(task.learn !== null);
  // Not in the order they were just read.
  const [queue, setQueue] = useState(() => (task.learn ? shuffled(task.items) : task.items));
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<Done[]>([]);
  const recordings = useRecordings(save, id);
  // The Learner's own sentences are natural speech, so their sounds feed the Error Profile, like a conversation's.
  const speech: Speech = { scorer, voice, activity: "free-practice", keep: recordings.keep };

  const card = useRef<HTMLElement>(null);
  useEffect(() => card.current?.scrollIntoView(), [learning, step]);
  useEffect(() => () => voice.stop(), []);

  const item = queue[0];
  const finished = !learning && !item && done.length > 0;
  useEffect(() => {
    if (finished) onRound();
  }, [finished]);

  function next(result: PhraseResult | null, due: string | null) {
    voice.stop();
    const isReturn = done.some((d) => d.item === item);
    if (result !== null && !isReturn) setDone([...done, { item: item!, result, due }]);
    setQueue(result === "missing" && !isReturn ? [...queue.slice(1), item!] : queue.slice(1));
    setStep(step + 1);
  }

  if (learning && task.learn) {
    return (
      <section class="card check-card" ref={card}>
        <h2>{task.learn.topic}</h2>
        <p class="muted small">{p.learnIntro}</p>
        {task.learn.items.map((i) => (
          <div key={i.code} class="new-phrase">
            <p class="muted small" lang="en">{p.insteadOf(i.plainer)}</p>
            <h3 lang="en">{i.phrase}</h3>
            <PhraseInfo item={i} voice={voice} />
          </div>
        ))}
        <div class="actions">
          <button
            type="button"
            class="primary"
            onClick={() => {
              voice.stop();
              setLearning(false);
            }}
          >
            {p.learnDone}
          </button>
          <button type="button" class="link" onClick={onDone}>{p.later}</button>
        </div>
      </section>
    );
  }

  if (item) {
    return (
      <section class="card check-card" ref={card}>
        <progress max={step + queue.length} value={step} aria-label={p.progressLabel} />
        <Step key={step} item={item} again={done.some((d) => d.item === item)} apiUrl={apiUrl} signIn={signIn} speech={speech} onReview={onReview} last={queue.length === 1} next={next} />
        <div class="actions">
          <button type="button" class="link" onClick={onDone}>{p.stop}</button>
        </div>
        <SavingNote status={recordings.status} retry={recordings.retry} />
      </section>
    );
  }

  return (
    <section class="card check-card" ref={card}>
      <h2>{done.length === 0 ? p.nothing : p.doneTitle(done.filter((d) => d.result === "correct").length, done.length)}</h2>
      <ul class="word-list">
        {done.map(({ item: { code, phrase }, result, due }) => (
          <li key={code}>
            <span>
              <span class={`mark ${result === "correct" ? "good" : "weak"}`} role="img" aria-label={p.results[result]}>{result === "correct" ? "✓" : "✗"}</span> <strong lang="en">{phrase}</strong>
              <span class="muted small word-detail">{p.results[result]}{due && ` · ${p.dueOn(day(due))}`}</span>
            </span>
          </li>
        ))}
      </ul>
      <SavingNote status={recordings.status} retry={recordings.retry} />
      <div class="actions">
        <button type="button" class="primary" onClick={onDone}>{inPlan ? strings.plan.continue : p.back}</button>
        {more && <button type="button" onClick={more}>{p.another}</button>}
      </div>
    </section>
  );
}

type Stage =
  | { kind: "asking" }
  /** Said aloud, not checked yet: a misheard sentence can be said again. */
  | { kind: "heard" }
  | { kind: "checking"; sentence: string }
  | { kind: "failed"; sentence: string; problem: ApiProblem }
  | { kind: "checked"; sentence: string; body: PhraseCheckResponse };

/** One item, from the plainer wording to what Claude says about the sentence. */
function Step(props: {
  item: PhraseSetItem;
  /** It was missing earlier in this round. */
  again: boolean;
  last: boolean;
  apiUrl: string;
  signIn: string;
  speech: Speech;
  onReview: (phrases: LearnerPhrases) => void;
  /** `result` is null for an item that was skipped. */
  next: (result: PhraseResult | null, due: string | null) => void;
}) {
  const { item, again, last, apiUrl, signIn, speech, onReview, next } = props;
  const p = strings.phrases;
  const t = strings.grammar.practice;
  const s = strings.grammar.speaking;
  const id = useMemo(() => crypto.randomUUID(), []);
  const [stage, setStage] = useState<Stage>({ kind: "asking" });
  const [hinted, setHinted] = useState(false);
  const [spoken, setSpoken] = useState<AttemptSubmission[]>([]);
  const said = transcript(spoken).slice(0, MAX_PHRASE_SENTENCE);

  async function check(sentence: string) {
    setStage({ kind: "checking", sentence });
    const result = await checkSentence(apiUrl, { id, code: item.code, sentence, hinted });
    if (result.kind !== "ok") return setStage({ kind: "failed", sentence, problem: result });
    onReview(result.body.phrases);
    setStage({ kind: "checked", sentence, body: result.body });
  }

  const due = stage.kind === "checked" ? (stage.body.phrases.cards[item.code]?.due ?? null) : null;
  return (
    <>
      <p class="muted small">{again ? p.askAgain : p.ask}</p>
      <p class="sentence" lang="en">{item.plainer}</p>
      {(stage.kind === "asking" || stage.kind === "heard") && (
        <>
          {hinted ? (
            <p>{p.hintLabel} <strong class="hint" lang="en">{phraseHint(item.phrase)}</strong></p>
          ) : (
            <p><button type="button" class="link hint-button" onClick={() => setHinted(true)}>{p.hint}</button></p>
          )}
          {stage.kind === "heard" && <p>{s.heard} <span lang="en">{said}</span></p>}
          <Speak
            speech={speech}
            signIn={signIn}
            seconds={SENTENCE_SECONDS}
            label={stage.kind === "asking" ? s.speak : s.again}
            next={stage.kind === "heard" && said !== "" && <button type="button" class="primary" onClick={() => void check(said)}>{t.check}</button>}
            heard={(attempts) => {
              setSpoken(attempts);
              setStage({ kind: "heard" });
            }}
          />
          <div class="actions">
            <button type="button" class="link hint-button" onClick={() => void check("")}>{p.forgotten}</button>
          </div>
        </>
      )}
      {stage.kind === "checking" && (
        <>
          {stage.sentence && <p lang="en">{stage.sentence}</p>}
          <p aria-busy="true">{stage.sentence ? p.checking : strings.talk.saving}</p>
        </>
      )}
      {stage.kind === "failed" && (
        <>
          <p lang="en">{stage.sentence}</p>
          <Failure problem={stage.problem} signIn={signIn} retry={() => void check(stage.sentence)} text={p.checkFailed} />
          <div class="actions">
            <button type="button" class="link hint-button" onClick={() => next(null, null)}>{p.skip}</button>
          </div>
        </>
      )}
      {stage.kind === "checked" && (
        <>
          <div role="status">
            <p class={`verdict ${stage.body.check.result === "correct" ? "good" : "weak"}`}>{stage.sentence === "" ? p.shown : p.results[stage.body.check.result]}</p>
            <h3 lang="en">{item.phrase}</h3>
            <div class="mistakes">
              {stage.sentence !== "" && <Line right={stage.body.check.result === "correct"} text={stage.sentence} label={t.yourAnswer} />}
              {stage.body.check.corrected && <Line right text={stage.body.check.corrected} label={t.rightForm} />}
            </div>
            {stage.body.check.feedback && <p class="tip" lang="pl">{stage.body.check.feedback}</p>}
          </div>
          {stage.body.check.corrected && (
            <button type="button" class="link hint-button" onClick={() => void speech.voice.play(stage.body.check.corrected, false)}>▶ {s.listen}</button>
          )}
          <details class="rule" open={stage.body.check.result === "missing"}>
            <summary>{p.about}</summary>
            <PhraseInfo item={item} voice={speech.voice} />
          </details>
          <Pronunciation attempts={spoken} />
          <p class="muted small">{stage.body.check.result === "missing" && !again ? p.returns : due && p.comesBack(day(due))}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => next(stage.body.check.result, due)}>
              {last && (again || stage.body.check.result !== "missing") ? t.finish : t.next}
            </button>
          </div>
        </>
      )}
    </>
  );
}

function shuffled<T>(list: readonly T[]): T[] {
  return list
    .map((value) => ({ value, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ value }) => value);
}
