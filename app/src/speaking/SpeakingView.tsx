import { storiesDue, type Story } from "@pronunciation-trainer/core";
import { strings } from "../strings";
import { topics } from "./content";
import type { SpeakingExerciseProps } from "./exercise";
import { Retelling, Tellings } from "./Retelling";
import { ThreeWays } from "./ThreeWays";
import type { SpeakingState } from "./use-speaking";
import { WithoutWord } from "./WithoutWord";

export type SpeakingTask = { exercise: "three-ways" | "without-word" } | { exercise: "retelling"; story: Story | null };

const topicOf = (story: Story) => topics.find((t) => t.id === story.topic)?.prompt ?? "";

/** The chosen exercise. */
export function SpeakingExercise({ task, ...props }: SpeakingExerciseProps & { task: SpeakingTask }) {
  if (task.exercise === "retelling") return <Retelling {...props} story={task.story} />;
  return task.exercise === "three-ways" ? <ThreeWays {...props} /> : <WithoutWord {...props} />;
}

/** The three speaking exercises to choose from, and the stories told so far. */
export function SpeakingView({ state, signIn, start }: { state: SpeakingState; signIn: string; /** Null while it cannot start. */ start: ((task: SpeakingTask) => void) | null }) {
  const t = strings.speaking;
  if (state.status !== "loaded") {
    return (
      <section class="card">
        <h2>{t.title}</h2>
        {state.status === "loading" ? <p aria-busy="true">{t.loading}</p> : <p role="alert">{t.loadFailed}</p>}
        {state.status === "failed" && (
          <div class="actions">
            <a class="button" href={signIn}>{strings.signIn}</a>
            <button type="button" onClick={state.reload}>{strings.retry}</button>
          </div>
        )}
      </section>
    );
  }
  const { stories } = state.speaking;
  const due = storiesDue(stories, new Date());
  return (
    <>
      <section class="card">
        <h2>{t.threeWays.title}</h2>
        <p class="muted small">{t.threeWays.intro}</p>
        <div class="actions">
          <button type="button" class="primary" disabled={!start} onClick={() => start?.({ exercise: "three-ways" })}>{t.start}</button>
        </div>
      </section>
      <section class="card phrases-card">
        <h2>{t.retelling.title}</h2>
        <p class="muted small">{t.retelling.intro}</p>
        {due.map((story) => (
          <div key={story.id} class="notice">
            <p class="small">{t.retelling.dueNow}</p>
            <p lang="en">{topicOf(story)}</p>
            <div class="actions">
              <button type="button" class="primary" disabled={!start} onClick={() => start?.({ exercise: "retelling", story })}>{t.retelling.tellThird}</button>
            </div>
          </div>
        ))}
        <div class="actions">
          <button type="button" class={due.length === 0 ? "primary" : ""} disabled={!start} onClick={() => start?.({ exercise: "retelling", story: null })}>{t.retelling.newStory}</button>
        </div>
        {stories.length > 0 && <h3>{t.retelling.yours}</h3>}
        {[...stories].reverse().map((story) => (
          <details key={story.id} class="rule">
            <summary><span lang="en">{topicOf(story)}</span></summary>
            <Tellings story={story} />
          </details>
        ))}
      </section>
      <section class="card">
        <h2>{t.withoutWord.title}</h2>
        <p class="muted small">{t.withoutWord.intro}</p>
        <div class="actions">
          <button type="button" class="primary" disabled={!start} onClick={() => start?.({ exercise: "without-word" })}>{t.start}</button>
        </div>
      </section>
    </>
  );
}
