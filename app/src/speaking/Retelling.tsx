import {
  compareTellings,
  dayOf,
  isLongEnough,
  laterDue,
  leastRecent,
  nextTelling,
  speechPace,
  TELLING_SECONDS,
  topicsTold,
  type SpokenWord,
  type Story,
  type TellingSubmission,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { SavingNote } from "../conversation/SavingNote";
import { Failure } from "../grammar/Exercise";
import { Speak, useRecordings, type Speech } from "../grammar/Speech";
import { day, strings } from "../strings";
import { saveTelling } from "./api";
import { topics } from "./content";
import type { SpeakingExerciseProps } from "./exercise";

type Stage =
  | { kind: "telling"; /** The last try was too short to compare. */ short: boolean }
  | { kind: "saving" }
  | { kind: "failed"; telling: TellingSubmission; problem: ApiProblem }
  | { kind: "told" };

/**
 * A story told for about 2 minutes and at once again in less time, or its third
 * telling about a week later. Speech rate and pauses are compared with the
 * first telling, without a pass or fail.
 */
export function Retelling({ story: due, state, apiUrl, signIn, scorer, voice, save, inPlan = false, onDone }: SpeakingExerciseProps & { /** A story to go on with; null starts a new one. */ story: Story | null }) {
  const t = strings.speaking.retelling;
  const storyId = useMemo(() => due?.id ?? crypto.randomUUID(), []);
  const [queue] = useState(() => (due ? topics.filter((topic) => topic.id === due.topic) : leastRecent(topics, topicsTold(state.speaking.stories))));
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>({ kind: "telling", short: false });
  const [did, setDid] = useState(false);
  const recordings = useRecordings(save, useMemo(() => crypto.randomUUID(), []));
  // A story is natural speech, so its sounds feed the Error Profile, like a conversation's.
  const speech: Speech = { scorer, voice, activity: "free-practice", keep: recordings.keep };

  const story = state.speaking.stories.find((s) => s.id === storyId) ?? null;
  // What is told now; null when nothing is left for today.
  const kind = story ? nextTelling(story, new Date()) : "first";
  const topic = queue[index % queue.length];

  const card = useRef<HTMLElement>(null);
  useEffect(() => card.current?.scrollIntoView(), [stage.kind]);

  async function send(telling: TellingSubmission) {
    setStage({ kind: "saving" });
    const result = await saveTelling(apiUrl, telling);
    if (result.kind !== "ok") return setStage({ kind: "failed", telling, problem: result });
    state.set(result.body);
    setDid(true);
    setStage({ kind: "told" });
  }

  function heard(timings: readonly SpokenWord[]) {
    const pace = speechPace([timings]);
    if (!isLongEnough(pace)) return setStage({ kind: "telling", short: true });
    void send({ id: crypto.randomUUID(), story: storyId, topic: topic!.id, pace });
  }

  return (
    <section class="card check-card" ref={card}>
      <h2>{t.title}</h2>
      <p class="sentence" lang="en">{topic?.prompt}</p>
      {stage.kind === "telling" && kind && topic ? (
        <>
          <p class="muted small">{t.ask[kind]}</p>
          {stage.short && <p class="notice" role="status">{t.tooShort}</p>}
          <Speak
            key={kind}
            speech={speech}
            signIn={signIn}
            seconds={TELLING_SECONDS[kind]}
            countdown
            label={t.start[kind]}
            heard={(_, timings) => heard(timings)}
          />
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(did)}>{inPlan ? (did ? strings.plan.continue : strings.plan.skip) : strings.speaking.leave}</button>
            {kind === "first" && queue.length > 1 && <button type="button" class="link" onClick={() => setIndex(index + 1)}>{t.another}</button>}
          </div>
        </>
      ) : stage.kind === "saving" ? (
        <p aria-busy="true">{strings.talk.saving}</p>
      ) : stage.kind === "failed" ? (
        <>
          <Failure problem={stage.problem} signIn={signIn} retry={() => void send(stage.telling)} text={t.failed} />
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(did)}>{inPlan ? strings.plan.continue : strings.speaking.leave}</button>
          </div>
        </>
      ) : (
        <>
          {story && <Tellings story={story} withDue={kind !== "again"} />}
          {kind === "again" ? (
            <>
              <p>{t.nowAgain}</p>
              <div class="actions">
                <button type="button" class="primary" onClick={() => setStage({ kind: "telling", short: false })}>{t.goAgain}</button>
                <button type="button" onClick={() => onDone(did)}>{inPlan ? strings.plan.continue : strings.speaking.leave}</button>
              </div>
            </>
          ) : (
            <div class="actions">
              <button type="button" class="primary" onClick={() => onDone(did)}>{inPlan ? strings.plan.continue : strings.speaking.back}</button>
            </div>
          )}
        </>
      )}
      <SavingNote status={recordings.status} retry={recordings.retry} />
    </section>
  );
}

/** The tellings of one story next to each other, and when the last one is due. */
export function Tellings({ story, withDue = true }: { story: Story; withDue?: boolean }) {
  const t = strings.speaking.retelling;
  const due = withDue ? laterDue(story) : null;
  return (
    <>
      <div class="trend-table tellings">
        <table>
          <thead>
            <tr>
              <th scope="col">{t.telling}</th>
              <th scope="col">{t.rate}</th>
              <th scope="col">{t.pauses}</th>
            </tr>
          </thead>
          <tbody>
            {compareTellings(story).map(({ telling, pausesPerMinute, change }) => (
              <tr key={telling.id}>
                <th scope="row">{t.kinds[telling.kind]}<span class="muted small">{day(dayOf(telling.at))}</span></th>
                <td>{telling.pace.wordsPerMinute}{change && <span class="muted small">{t.rateChange[change.rate]}</span>}</td>
                <td>{pausesPerMinute}{change && <span class="muted small">{t.pauseChange[change.pauses]}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted small">{t.explain}</p>
      {due && <p class="small">{due <= dayOf(new Date()) ? t.dueNow : t.dueOn(day(due))}</p>}
    </>
  );
}
